import AuthenticationServices
import SwiftUI

extension Theme {
    static let coin = Theme.gold
}

/// Coin icon used across the app.
struct CoinIcon: View {
    var size: CGFloat = 15
    var body: some View {
        XIcon("Coin", size: size * 1.3)
    }
}

/// The device's coin balance; tap to buy more.
struct CoinBadge: View {
    var dark = false
    private let store = CoinStore.shared

    var body: some View {
        Button { store.open() } label: {
            HStack(spacing: 6) {
                XIcon("Coin", size: 24)
                Text(store.balance.formatted()).monospacedDigit()
            }
            .font(.system(size: 15, weight: .semibold, design: .rounded))
            .foregroundStyle(dark ? Color.white : Color.primary)
            .padding(.leading, 6)
            .padding(.trailing, 13)
            .frame(minWidth: 44, minHeight: 40)
            .background(dark ? AnyShapeStyle(.black.opacity(0.45)) : AnyShapeStyle(Theme.surface), in: Capsule())
            .overlay(Capsule().strokeBorder(dark ? Color.white.opacity(0.18) : Theme.line))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(store.balance) coins. Buy coins")
    }
}

/// The coin ring: balance against the last top-up.
struct CoinRing: View {
    let value: Int
    let max: Int
    var body: some View {
        let f = max > 0 ? min(1, Double(value) / Double(max)) : 0
        ZStack {
            Circle().stroke(Color(.tertiarySystemFill), lineWidth: 11)
            Circle()
                .trim(from: 0, to: f)
                .stroke(value == 0 ? Color.red : Theme.coin, style: StrokeStyle(lineWidth: 11, lineCap: .round))
                .rotationEffect(.degrees(-90))
            VStack(spacing: 2) {
                Text("\(value)").font(.system(size: 34, weight: .heavy)).monospacedDigit()
                Text("coins left").font(.system(size: 12, weight: .semibold)).foregroundStyle(.secondary)
            }
        }
        .frame(width: 132, height: 132)
        .accessibilityElement(children: .combine)
    }
}

/// The coin sheet: usage (default), packs, or "out of coins" when an action was blocked.
struct CoinsSheet: View {
    enum Mode { case usage, buy, out }

    @Environment(\.webAuthenticationSession) private var webAuth
    @Environment(\.dismiss) private var dismiss
    private let store = CoinStore.shared
    @State private var mode: Mode = .usage
    @State private var pick: String?

    private var offers: [CoinOffer] { CoinOffer.offers(store.packs) }
    /// The pack to recommend: the most popular one, unless it wouldn't cover what the blocked action
    /// costs; then the smallest that would (or the largest there is).
    private var popular: CoinOffer? {
        let usual = offers.first { $0.tag == "Most popular" } ?? offers.first
        let short = store.sheetNeed - store.balance
        guard mode == .out, short > 0, let u = usual, u.pack.coins < short else { return usual }
        return offers.first { $0.pack.coins >= short } ?? offers.max { $0.pack.coins < $1.pack.coins }
    }
    private var chosen: CoinOffer? { offers.first { $0.id == pick } ?? popular }
    private var usage: CoinUsage { store.usage }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    switch mode {
                    case .usage: usageView
                    case .buy: buyView
                    case .out: outView
                    }
                    Text("Secure payment by Stripe. Coins stay on this device and never expire. Failed searches and refreshes are refunded.")
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 16)
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 20)
            }
            .navigationTitle(mode == .buy ? "Get more coins" : mode == .out ? "Out of coins" : "Coins")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if mode == .buy && store.sheetReason == nil {
                    ToolbarItem(placement: .cancellationAction) {
                        Button { mode = .usage } label: { Image(systemName: "chevron.left") }
                            .accessibilityLabel("Back")
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .alert(store.message ?? "", isPresented: Binding(
                get: { store.message != nil },
                set: { if !$0 { store.message = nil } }
            )) {
                Button("OK", role: .cancel) {}
            }
        }
        .presentationDragIndicator(.visible)
        .onAppear { mode = store.sheetReason == nil ? .usage : .out }
    }

    // MARK: Usage

    @ViewBuilder private var usageView: some View {
        if let days = CoinOffer.daysLeft(store.balance, perDay: usage.perDay) {
            (Text("Heads up: ").bold()
                + Text("at your pace (~\(Self.pace(usage.perDay)) a day) your coins last \(days == 0 ? "less than a day" : "about \(days) day\(days == 1 ? "" : "s")")."))
                .font(.system(size: 14))
                .padding(.horizontal, 16).padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
                .padding(.top, 8)
        }
        HStack(spacing: 20) {
            CoinRing(value: store.balance, max: Swift.max(usage.lastTopUp, store.balance))
            VStack(alignment: .leading, spacing: 2) {
                Text("About \(store.balance / Swift.max(1, store.costs.search)) searches")
                    .font(.system(size: 16, weight: .bold))
                Text("or \(store.balance / Swift.max(1, store.costs.refresh)) ranking refreshes")
                    .font(.system(size: 14)).foregroundStyle(.secondary)
                Text("\(store.costs.search) coin a search · \(store.costs.refresh) a refresh")
                    .font(.system(size: 12)).foregroundStyle(.secondary).padding(.top, 6)
            }
        }
        .padding(.top, 20)

        if let perDay = store.freeSearchesPerDay, perDay > 0, let left = store.freeSearchesLeft {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Free searches today").font(.system(size: 13, weight: .semibold))
                    Spacer()
                    Text("\(left) of \(perDay) left").font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.secondary).monospacedDigit()
                }
                ProgressView(value: Double(min(left, perDay)), total: Double(perDay)).tint(Theme.accent)
                Text("Shared by everyone; then searches use coins.")
                    .font(.system(size: 12)).foregroundStyle(.secondary)
            }
            .padding(.top, 20)
        }

        Text("LAST 7 DAYS")
            .font(.system(size: 13, weight: .bold)).foregroundStyle(.secondary)
            .padding(.top, 20).padding(.bottom, 8)
        VStack(spacing: 0) {
            row("Searches", "\(usage.searches * store.costs.search) coins")
            Divider()
            row("Ranking refreshes", "\(usage.refreshes * store.costs.refresh) coins")
            Divider()
            row("Total", "\(usage.spent) coins").bold()
        }
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color(.separator)))

        Button { mode = .buy } label: {
            Label("Buy more coins", systemImage: "circle.circle.fill")
        }
        .buttonStyle(PrimaryPill())
        .padding(.top, 20)
    }

    private func row(_ name: String, _ value: String) -> some View {
        HStack {
            Text(name)
            Spacer()
            Text(value).monospacedDigit()
        }
        .font(.system(size: 15))
        .padding(.horizontal, 16)
        .frame(minHeight: 48)
    }

    // MARK: Out of coins

    @ViewBuilder private var outView: some View {
        VStack(spacing: 14) {
            CoinRing(value: store.balance, max: Swift.max(usage.lastTopUp, 1))
            if let reason = store.sheetReason {
                Text(reason).font(.system(size: 15)).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 12)

        if store.payments, let p = popular {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("RECOMMENDED").font(.system(size: 12, weight: .bold)).foregroundStyle(Theme.accent)
                    Text("\(p.pack.coins) coins").font(.system(size: 17, weight: .heavy))
                    Text("About \(p.pack.coins / Swift.max(1, store.costs.search)) searches")
                        .font(.system(size: 13)).foregroundStyle(.secondary)
                }
                Spacer()
                Text(p.pack.price).font(.system(size: 18, weight: .heavy))
            }
            .padding(16)
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.accent, lineWidth: 2))
            .padding(.top, 20)

            Button { buy(p) } label: { buyLabel("Buy \(p.pack.coins) coins · \(p.pack.price)", id: p.id) }
                .buttonStyle(PrimaryPill())
                .disabled(store.buying != nil)
                .padding(.top, 16)
        } else if !store.payments {
            unavailable.padding(.top, 20)
        }
        Button("See all packs") { mode = .buy }
            .buttonStyle(QuietPill()).padding(.top, 8)
        Button("Not now") { dismiss() }
            .buttonStyle(QuietPill())
    }

    // MARK: Packs

    @ViewBuilder private var buyView: some View {
        Text("You have \(store.balance) coins\(usage.perDay > 0 ? " · you use about \(Self.pace(usage.perDay)) a day" : "")")
            .font(.system(size: 14)).foregroundStyle(.secondary)
            .frame(maxWidth: .infinity)
            .padding(.top, 4)
        if !store.payments {
            unavailable.padding(.top, 16)
        } else {
            VStack(spacing: 10) {
                ForEach(offers) { o in offerRow(o) }
            }
            .padding(.top, 16)
            if let c = chosen {
                Button { buy(c) } label: { buyLabel("Continue · \(c.pack.price)", id: c.id) }
                    .buttonStyle(PrimaryPill())
                    .disabled(store.buying != nil)
                    .padding(.top, 20)
            }
        }
    }

    private func offerRow(_ o: CoinOffer) -> some View {
        let on = o.id == chosen?.id
        let lasts = CoinOffer.daysLeft(o.pack.coins, perDay: usage.perDay)
        return Button { pick = o.id } label: {
            HStack(spacing: 12) {
                ZStack {
                    Circle().stroke(on ? Theme.accent : Color.secondary, lineWidth: 2).frame(width: 20, height: 20)
                    if on { Circle().fill(Theme.accent).frame(width: 10, height: 10) }
                }
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 8) {
                        Text("\(o.pack.coins) coins").font(.system(size: 16, weight: .bold))
                        if let tag = o.tag {
                            Text(tag).font(.system(size: 11, weight: .bold)).foregroundStyle(.white)
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .background(Theme.accent, in: Capsule())
                        }
                    }
                    Text(lasts.map { "Lasts about \($0) day\($0 == 1 ? "" : "s") at your pace" }
                        ?? "About \(o.pack.coins / Swift.max(1, store.costs.search)) searches")
                        .font(.system(size: 13)).foregroundStyle(.secondary)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(o.pack.price).font(.system(size: 16, weight: .heavy))
                    if o.save > 0 {
                        HStack(spacing: 4) {
                            Text(CoinPack(id: "", coins: 0, cents: o.fullCents).price).strikethrough()
                            Text("−\(o.save)%").bold().foregroundStyle(.green)
                        }
                        .font(.system(size: 12)).foregroundStyle(.secondary)
                    }
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .frame(minHeight: 68)
            .background(on ? Theme.accent.opacity(0.12) : Color.clear, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(on ? Theme.accent : Color(.separator), lineWidth: 2))
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: Helpers

    private var unavailable: some View {
        Text("Coin purchases aren't available yet.")
            .font(.system(size: 14))
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder private func buyLabel(_ text: String, id: String) -> some View {
        HStack(spacing: 8) {
            if store.buying == id { ProgressView().tint(.white) }
            Text(text)
        }
    }

    private func buy(_ o: CoinOffer) {
        Task { await store.buy(o.pack, using: webAuth) }
    }

    static func pace(_ perDay: Double) -> String {
        perDay == perDay.rounded() ? String(Int(perDay)) : String(format: "%.1f", perDay)
    }
}

/// Full-width filled button (the sheet's main action).
struct PrimaryPill: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .bold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Theme.accent, in: Capsule())
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

/// Full-width plain text button.
struct QuietPill: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// A visible "refresh now" for a ranking, paid in coins. Disabled for a few minutes after any refresh.
struct PaidRefreshButton: View {
    let range: TimeRange
    let refreshedAt: Date?
    var dark = false
    /// Just the arrow (faded while a refresh isn't possible yet), for the toolbar.
    var iconOnly = false
    /// The For you style (arrow, coin, price in one capsule) on the page's own colours.
    var pill = false
    let onDone: () async -> Void

    private let store = CoinStore.shared
    @State private var confirm = false
    @State private var working = false
    @State private var message: String?

    var body: some View {
        TimelineView(.periodic(from: .now, by: 15)) { context in
            let cooling = refreshedAt.map { context.date.timeIntervalSince($0) < Double(store.cooldownMin * 60) } ?? false
            let capsule = dark || pill
            // Right after an update there is nothing to pay for: the capsule steps aside and takes no
            // room, so the buttons beside it close up to the edge.
            if capsule && cooling && !working {
                EmptyView()
            } else {
            Button(action: tap) {
                if iconOnly {
                    ZStack(alignment: .topTrailing) {
                        if working {
                            ProgressView()
                        } else {
                            XIcon("IconRefresh", size: 20)
                                .foregroundStyle(cooling ? Color.secondary : Color.primary)
                        }
                    }
                    .frame(width: 44, height: 44)
                    .background(Theme.surface, in: Circle())
                    .overlay(Circle().strokeBorder(Theme.line))
                    .contentShape(Circle())
                } else if capsule {
                    HStack(spacing: 5) {
                        if working {
                            ProgressView().controlSize(.small).tint(dark ? .white : nil)
                        } else {
                            XIcon("IconRefresh", size: 18)
                        }
                        if store.refreshIsFree {
                            Text("Free")
                        } else {
                            XIcon("Coin", size: 20)
                            Text("\(store.costs.refresh)").monospacedDigit()
                        }
                    }
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .foregroundStyle(dark ? Color.white : Color.primary)
                    .padding(.horizontal, 13)
                    .frame(minHeight: 44)
                    .background(dark ? AnyShapeStyle(.black.opacity(0.35)) : AnyShapeStyle(Theme.surface), in: Capsule())
                    .overlay(Capsule().strokeBorder(dark ? Color.white.opacity(0.18) : Theme.line))
                    .contentShape(Capsule())
                } else {
                    // "Updated 1h ago", with a refresh arrow when a paid refresh is possible.
                    HStack(spacing: 8) {
                        if working {
                            ProgressView().controlSize(.small)
                        }
                        Text(Self.updatedText(refreshedAt, now: context.date))
                            .foregroundStyle(.secondary)
                        if !cooling && !working {
                            XIcon("IconRefresh", size: 15)
                                .foregroundStyle(.primary)
                        }
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(Theme.surface, in: Capsule())
                    .overlay(Capsule().strokeBorder(Theme.line))
                    .contentShape(Capsule())
                }
            }
            .buttonStyle(.plain)
            .disabled(working || cooling)
            .accessibilityLabel(cooling
                ? Self.updatedText(refreshedAt, now: context.date)
                : "\(Self.updatedText(refreshedAt, now: context.date)). Refresh now \(priceText)")
            }
        }
        .confirmationDialog("Refresh this ranking now?", isPresented: $confirm, titleVisibility: .visible) {
            Button(store.refreshIsFree ? "Refresh for free" : "Refresh for \(store.costs.refresh) coins") { Task { await run() } }
        } message: {
            Text("Rankings update on their own every few minutes. A refresh pulls the newest videos from X right away. \(store.refreshIsFree ? "Free refreshes left today: \(store.freeRefreshesLeft)." : "You have \(store.balance) coins.")")
        }
        .alert(message ?? "", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
            Button("OK", role: .cancel) {}
        }
    }

    static func updatedText(_ refreshedAt: Date?, now: Date) -> String {
        guard let refreshedAt else { return "Refresh" }
        let ago = Format.timeAgo(refreshedAt, now: now)
        return ago == "now" ? "Updated just now" : "Updated \(ago) ago"
    }

    private var priceText: String {
        store.refreshIsFree ? "free" : "for \(store.costs.refresh) coins"
    }

    private func tap() {
        if !store.refreshIsFree && store.balance < store.costs.refresh {
            store.open("Refreshing a ranking costs \(store.costs.refresh) coins.", need: store.costs.refresh)
        } else {
            confirm = true
        }
    }

    private func run() async {
        working = true
        defer { working = false }
        do {
            let r = try await store.api.refresh(range: range, filter: Settings.contentFilter())
            store.set(balance: r.balance)
            if let left = r.freeRefreshesLeft { store.set(freeRefreshesLeft: left) }
            await onDone()
        } catch APIError.notEnoughCoins(let balance, let cost) {
            store.set(balance: balance)
            store.open("Refreshing a ranking costs \(cost) coins.", need: cost)
        } catch APIError.cooldown {
            await onDone() // someone else just refreshed it; nothing was charged
        } catch {
            message = error.localizedDescription
        }
    }
}
