import AuthenticationServices
import SwiftUI

/// This install's coin wallet (bought with Stripe, spent on searches and ranking refreshes).
/// The balance lives on the server, keyed by the install's random id, so it stays with this device.
@MainActor
@Observable
final class CoinStore {
    static let shared = CoinStore()

    private(set) var balance = 0
    /// Searches left today in the pool everyone shares before searches cost coins (nil until loaded).
    private(set) var freeSearchesLeft: Int?
    /// Free ranking refreshes left today (0 once they're used, or on an older server).
    private(set) var freeRefreshesLeft = 0
    private(set) var packs: [CoinPack] = [
        CoinPack(id: "small", coins: 50, cents: 99), CoinPack(id: "large", coins: 300, cents: 499),
        CoinPack(id: "xl", coins: 800, cents: 1199), CoinPack(id: "max", coins: 2000, cents: 2499),
    ]
    private(set) var costs = Wallet.Costs(search: 1, refresh: 2)
    private(set) var cooldownMin = 5
    private(set) var payments = true
    private(set) var usage = CoinUsage()
    private(set) var freeSearchesPerDay: Int?
    /// One-time features this device has bought ("people").
    private(set) var unlocks: Set<String> = []
    /// An unlock in progress.
    private(set) var unlocking = false
    /// The pack whose checkout is open.
    private(set) var buying: String?

    var showSheet = false
    /// Why the coin sheet opened ("A refresh costs 2 coins."), shown at its top.
    private(set) var sheetReason: String?
    /// The coins the blocked action costs, so the sheet recommends a pack that covers it.
    private(set) var sheetNeed = 0
    /// A result to show in an alert ("Added 50 coins.").
    var message: String?

    let api: APIClient
    init(api: APIClient = .shared) { self.api = api }

    static let pendingKey = "twitpic.pendingCoinSession"

    func open(_ reason: String? = nil, need: Int = 0) {
        sheetReason = reason
        sheetNeed = need
        showSheet = true
    }

    /// Loads the wallet and credits any purchase that finished while the app was away.
    func load() async {
        if let w = try? await api.wallet() {
            balance = w.balance
            freeSearchesLeft = w.freeSearchesLeft
            freeRefreshesLeft = w.freeRefreshesLeft ?? 0
            packs = w.packs
            costs = w.costs
            cooldownMin = w.refreshCooldownMin
            payments = w.payments
            usage = w.usage ?? CoinUsage()
            freeSearchesPerDay = w.freeSearchesPerDay
            unlocks = Set(w.unlocks ?? [])
        }
        await claimPending()
    }

    func set(balance: Int) { self.balance = balance }
    func set(freeRefreshesLeft: Int) { self.freeRefreshesLeft = freeRefreshesLeft }

    /// The next refresh is one of today's free ones.
    var refreshIsFree: Bool { costs.refresh > 0 && freeRefreshesLeft > 0 }

    /// The Women / Men filter's one-time price.
    var peopleCost: Int { costs.people ?? 1000 }
    var hasPeopleFilter: Bool { peopleCost == 0 || unlocks.contains("people") }

    /// A topic filter's one-time price ("memes", "violence").
    func topicCost(_ topic: String) -> Int {
        // Violence and Ads & promos are free; Memes is a paid unlock (the wallet has the live prices).
        switch topic {
        case "memes": costs.memes ?? 300
        case "violence": costs.violence ?? 0
        default: 0
        }
    }

    func hasTopic(_ topic: String) -> Bool { topicCost(topic) == 0 || unlocks.contains(topic) }

    /// Buys a topic filter. Opens the coin sheet when the balance is short. True once unlocked.
    func unlockTopic(_ topic: String, label: String) async -> Bool {
        if hasTopic(topic) { return true }
        guard !unlocking else { return false }
        let cost = topicCost(topic)
        if balance < cost {
            open("Filtering \(label.lowercased()) is a one-time unlock for \(cost) coins.", need: cost)
            return false
        }
        unlocking = true
        defer { unlocking = false }
        do {
            let r = try await api.unlock(topic)
            balance = r.balance
            unlocks = Set(r.unlocks)
            return unlocks.contains(topic)
        } catch let APIError.notEnoughCoins(b, cost) {
            balance = b
            open("Filtering \(label.lowercased()) is a one-time unlock for \(cost) coins.", need: cost)
        } catch {
            message = error.localizedDescription
        }
        return false
    }

    /// Buys the Women / Men filter. Opens the coin sheet when the balance is short. True once unlocked.
    func unlockPeople() async -> Bool {
        if hasPeopleFilter { return true }
        guard !unlocking else { return false }
        if balance < peopleCost {
            open("Showing only women or only men is a one-time unlock for \(peopleCost) coins.", need: peopleCost)
            return false
        }
        unlocking = true
        defer { unlocking = false }
        do {
            let r = try await api.unlock("people")
            balance = r.balance
            unlocks = Set(r.unlocks)
            return unlocks.contains("people")
        } catch let APIError.notEnoughCoins(b, cost) {
            balance = b
            open("Showing only women or only men is a one-time unlock for \(cost) coins.", need: cost)
        } catch {
            message = error.localizedDescription
        }
        return false
    }

    func apply(_ r: SearchResult) {
        if let b = r.balance { balance = b }
        if let f = r.freeSearchesLeft { freeSearchesLeft = f }
    }

    var canSearch: Bool { Self.canSearch(freeLeft: freeSearchesLeft, balance: balance, cost: costs.search) }

    nonisolated static func canSearch(freeLeft: Int?, balance: Int, cost: Int) -> Bool {
        guard let freeLeft else { return true }
        return freeLeft > 0 || balance >= cost
    }

    /// The Checkout session id from Stripe's return link (twitpic://coins?session_id=cs_…).
    nonisolated static func sessionID(from url: URL) -> String? {
        let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "session_id" }?.value
        guard let id, id.range(of: #"^cs_(test|live)_[A-Za-z0-9]{10,200}$"#, options: .regularExpression) != nil else { return nil }
        return id
    }

    // MARK: Buying

    func buy(_ pack: CoinPack, using auth: WebAuthenticationSession) async {
        guard buying == nil else { return }
        buying = pack.id
        defer { buying = nil }
        do {
            let start = try await api.checkout(pack: pack.id)
            if let id = start.sessionId { savePending(id) }
            let callback = try await auth.authenticate(using: start.url, callbackURLScheme: "twitpic", preferredBrowserSession: .ephemeral)
            if let id = Self.sessionID(from: callback) {
                await claim(id)
            } else {
                clearPending()
            }
        } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin {
            // Closed the page: if the payment went through anyway, credit it.
            await claimPending()
        } catch {
            message = error.localizedDescription
        }
    }

    /// Credits a paid session, retrying briefly while Stripe finishes the payment.
    private func claim(_ id: String) async {
        for attempt in 0..<4 {
            do {
                let r = try await api.claim(sessionID: id)
                balance = r.balance
                clearPending()
                message = r.added > 0 ? "Added \(r.added) coins." : nil
                return
            } catch APIError.unpaid {
                if attempt < 3 { try? await Task.sleep(for: .seconds(2)) }
            } catch {
                message = "\(error.localizedDescription) Your purchase is saved and will be added the next time you open xvideo."
                return
            }
        }
        message = "The payment hasn't gone through yet. Your coins will be added once it does."
    }

    /// Retries a purchase saved before checkout (the app may have closed mid-payment). Kept for a day.
    private func claimPending() async {
        guard let raw = UserDefaults.standard.string(forKey: Self.pendingKey) else { return }
        let parts = raw.split(separator: "|")
        guard parts.count == 2, let at = Double(parts[1]), Date().timeIntervalSince1970 - at < 86_400 else {
            return clearPending()
        }
        let id = String(parts[0])
        do {
            let r = try await api.claim(sessionID: id)
            balance = r.balance
            clearPending()
            if r.added > 0 { message = "Added \(r.added) coins." }
        } catch {
            // Not paid yet, offline, or the server is busy: try again next launch until it expires.
        }
    }

    private func savePending(_ id: String) {
        UserDefaults.standard.set("\(id)|\(Date().timeIntervalSince1970)", forKey: Self.pendingKey)
    }

    private func clearPending() {
        UserDefaults.standard.removeObject(forKey: Self.pendingKey)
    }
}
