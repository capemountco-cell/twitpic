import AuthenticationServices
import SwiftUI

extension Theme {
    static let coin = Color(red: 1, green: 184 / 255, blue: 0)
}

/// Coin icon used across the app.
struct CoinIcon: View {
    var size: CGFloat = 15
    var body: some View {
        Image(systemName: "circle.circle.fill")
            .font(.system(size: size, weight: .bold))
            .foregroundStyle(Theme.coin)
            .accessibilityHidden(true)
    }
}

/// The device's coin balance; tap to buy more.
struct CoinBadge: View {
    var dark = false
    private let store = CoinStore.shared

    var body: some View {
        Button { store.open() } label: {
            HStack(spacing: 4) {
                CoinIcon()
                Text("\(store.balance)").monospacedDigit()
            }
            .font(.system(size: 15, weight: .bold))
            .foregroundStyle(dark ? Color.white : Color.primary)
            .padding(.horizontal, 10)
            .frame(minWidth: 44, minHeight: dark ? 44 : 32)
            .background(dark ? AnyShapeStyle(.black.opacity(0.35)) : AnyShapeStyle(Color(.secondarySystemFill)), in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(store.balance) coins. Buy coins")
    }
}

/// Balance, prices and Stripe checkout.
struct CoinsSheet: View {
    @Environment(\.webAuthenticationSession) private var webAuth
    @Environment(\.dismiss) private var dismiss
    private let store = CoinStore.shared

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(spacing: 6) {
                        HStack(spacing: 8) {
                            CoinIcon(size: 30)
                            Text("\(store.balance)")
                                .font(.system(size: 44, weight: .heavy))
                                .monospacedDigit()
                        }
                        Text(store.balance == 1 ? "coin" : "coins")
                            .font(.system(size: 15))
                            .foregroundStyle(.secondary)
                        if let reason = store.sheetReason {
                            Text(reason)
                                .font(.system(size: 15, weight: .semibold))
                                .multilineTextAlignment(.center)
                                .padding(.top, 6)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                }

                Section {
                    ForEach(store.packs) { pack in
                        Button {
                            Task { await store.buy(pack, using: webAuth) }
                        } label: {
                            HStack {
                                CoinIcon(size: 20)
                                Text("\(pack.coins) coins").font(.system(size: 17, weight: .semibold))
                                Spacer()
                                if store.buying == pack.id {
                                    ProgressView()
                                } else {
                                    Text(pack.price)
                                        .font(.system(size: 15, weight: .bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 14)
                                        .frame(minHeight: 32)
                                        .background(Theme.accent, in: Capsule())
                                }
                            }
                            .frame(minHeight: 44)
                        }
                        .foregroundStyle(.primary)
                        .disabled(store.buying != nil || !store.payments)
                    }
                } header: {
                    Text("Buy coins")
                } footer: {
                    Text(store.payments
                        ? "Secure checkout by Stripe. Coins stay on this device."
                        : "Coin purchases aren't available yet.")
                }

                Section("What coins do") {
                    LabeledContent("Search") {
                        Text(searchPrice)
                    }
                    LabeledContent("Refresh a ranking now") {
                        Text("\(store.costs.refresh) coins")
                    }
                    Text("Rankings update on their own once a day. A refresh pulls the newest videos from X right away, for everyone.")
                        .font(.system(size: 14))
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Coins")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .alert(store.message ?? "", isPresented: Binding(
                get: { store.message != nil },
                set: { if !$0 { store.message = nil } }
            )) {
                Button("OK", role: .cancel) {}
            }
        }
    }

    private var searchPrice: String {
        let coin = store.costs.search == 1 ? "1 coin" : "\(store.costs.search) coins"
        guard let free = store.freeSearchesLeft, free > 0 else { return coin }
        return "Free today (\(free) left), then \(coin)"
    }
}

/// A visible "refresh now" for a ranking, paid in coins. Disabled for a few minutes after any refresh.
struct PaidRefreshButton: View {
    let range: TimeRange
    let refreshedAt: Date?
    var dark = false
    let onDone: () async -> Void

    private let store = CoinStore.shared
    @State private var confirm = false
    @State private var working = false
    @State private var message: String?

    var body: some View {
        TimelineView(.periodic(from: .now, by: 15)) { context in
            let cooling = refreshedAt.map { context.date.timeIntervalSince($0) < Double(store.cooldownMin * 60) } ?? false
            Button(action: tap) {
                if dark {
                    HStack(spacing: 5) {
                        if working {
                            ProgressView().controlSize(.small).tint(.white)
                        } else {
                            Image(systemName: cooling ? "checkmark" : "arrow.clockwise")
                        }
                        if cooling {
                            Text("New")
                        } else {
                            CoinIcon(size: 13)
                            Text("\(store.costs.refresh)").monospacedDigit()
                        }
                    }
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 12)
                    .frame(minHeight: 44)
                    .background(.black.opacity(0.35), in: Capsule())
                    .contentShape(Capsule())
                    .opacity(cooling ? 0.6 : 1)
                } else {
                    // "Updated 1h ago": a green dot right after an update, a refresh arrow when a paid refresh is possible.
                    HStack(spacing: 8) {
                        if working {
                            ProgressView().controlSize(.small)
                        } else if cooling {
                            Circle().fill(Color.green).frame(width: 8, height: 8)
                        }
                        Text(Self.updatedText(refreshedAt, now: context.date))
                            .foregroundStyle(.secondary)
                        if !cooling && !working {
                            Image(systemName: "arrow.clockwise")
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(.primary)
                        }
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(Color(.secondarySystemFill), in: Capsule())
                    .contentShape(Capsule())
                }
            }
            .buttonStyle(.plain)
            .disabled(working || cooling)
            .accessibilityLabel(cooling
                ? "Ranking just updated"
                : "\(Self.updatedText(refreshedAt, now: context.date)). Refresh now for \(store.costs.refresh) coins")
        }
        .confirmationDialog("Refresh this ranking now?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Refresh for \(store.costs.refresh) coins") { Task { await run() } }
        } message: {
            Text("Rankings update on their own once a day. A refresh pulls the newest videos from X right away. You have \(store.balance) coins.")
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

    private func tap() {
        if store.balance < store.costs.refresh {
            store.open("Refreshing a ranking costs \(store.costs.refresh) coins.")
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
            await onDone()
        } catch APIError.notEnoughCoins(let balance, let cost) {
            store.set(balance: balance)
            store.open("Refreshing a ranking costs \(cost) coins.")
        } catch APIError.cooldown {
            await onDone() // someone else just refreshed it; nothing was charged
        } catch {
            message = error.localizedDescription
        }
    }
}
