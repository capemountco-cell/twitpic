import SwiftData
import SwiftUI

struct VideoTile: View {
    let video: Video
    var rank: Int?

    var body: some View {
        Color(.secondarySystemBackground)
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                AsyncImage(url: video.video.poster, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFill()
                    } else {
                        Image(systemName: "play.fill").font(.title2).foregroundStyle(.secondary)
                    }
                }
            }
            .overlay {
                LinearGradient(colors: [.black.opacity(0.1), .clear, .black.opacity(0.7)], startPoint: .top, endPoint: .bottom)
            }
            .overlay(alignment: .topLeading) {
                if let rank {
                    Text("\(rank)")
                        .font(.system(size: 13, weight: .bold).monospacedDigit())
                        .foregroundStyle(rank <= 3 ? .black : .white)
                        .frame(minWidth: 28, minHeight: 28)
                        .padding(.horizontal, rank > 9 ? 4 : 0)
                        .background(Theme.rankColor(rank), in: RoundedRectangle(cornerRadius: 6))
                        .padding(8)
                }
            }
            .overlay(alignment: .topTrailing) {
                let d = Format.duration(video.video.durationMs)
                if !d.isEmpty {
                    Text(d)
                        .font(.system(size: 12, weight: .semibold).monospacedDigit())
                        .foregroundStyle(.white)
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(.black.opacity(0.7), in: RoundedRectangle(cornerRadius: 4))
                        .padding(8)
                }
            }
            .overlay(alignment: .bottomLeading) {
                HStack(spacing: 10) {
                    Label(Format.compact(video.stats.likes), systemImage: "heart.fill")
                    if video.stats.views > 0 {
                        Label(Format.compact(video.stats.views), systemImage: "eye")
                    }
                }
                .labelStyle(TightLabel())
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(.white)
                .padding(8)
            }
            .clipShape(RoundedRectangle(cornerRadius: Theme.tileRadius, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: Theme.tileRadius, style: .continuous))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText)
            .accessibilityAddTraits(.isButton)
    }

    private var accessibilityText: String {
        var parts: [String] = []
        if let rank { parts.append("Number \(rank)") }
        parts.append("Video by \(video.author.name)")
        parts.append("\(Format.compact(video.stats.likes)) likes")
        if !video.text.isEmpty { parts.append(String(video.text.prefix(80))) }
        return parts.joined(separator: ", ")
    }
}

struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon.imageScale(.small)
            configuration.title
        }
    }
}

struct VideoGrid: View {
    let videos: [Video]
    var showRank = false
    let onOpen: (Int) -> Void

    private let columns = [GridItem(.adaptive(minimum: 150, maximum: 260), spacing: 8)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 8) {
            ForEach(Array(videos.enumerated()), id: \.element.id) { index, video in
                Button { onOpen(index) } label: {
                    VideoTile(video: video, rank: showRank ? index + 1 : nil)
                }
                .buttonStyle(PressableStyle())
            }
        }
    }
}

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// Capsule chips, like the web app's range tabs.
struct ChipPicker<T: Hashable & Identifiable>: View {
    let options: [T]
    @Binding var selection: T
    let label: (T) -> String
    var filled = true

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: filled ? 4 : 8) {
                ForEach(options) { option in
                    let selected = option == selection
                    Button {
                        withAnimation(.snappy) { selection = option }
                    } label: {
                        Text(label(option))
                            .font(.system(size: filled ? 15 : 14, weight: .semibold))
                            .padding(.horizontal, 16)
                            .frame(minHeight: 44)
                            .foregroundStyle(chipForeground(selected))
                            .background(chipBackground(selected), in: Capsule())
                            .overlay {
                                if !filled {
                                    Capsule().strokeBorder(selected ? Theme.accent : Color(.separator), lineWidth: 1)
                                }
                            }
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.horizontal, 16)
        }
    }

    private func chipForeground(_ selected: Bool) -> Color {
        if filled { return selected ? Color(.systemBackground) : .secondary }
        return selected ? Theme.accent : .secondary
    }

    private func chipBackground(_ selected: Bool) -> Color {
        if filled { return selected ? Color.primary : .clear }
        return selected ? Theme.accent.opacity(0.1) : .clear
    }
}

struct LiveDot: View {
    @State private var pulse = false

    var body: some View {
        ZStack {
            Circle().fill(Theme.like.opacity(0.5)).frame(width: 8, height: 8)
                .scaleEffect(pulse ? 2.2 : 1).opacity(pulse ? 0 : 1)
            Circle().fill(Theme.like).frame(width: 8, height: 8)
        }
        .onAppear {
            withAnimation(.easeOut(duration: 1.2).repeatForever(autoreverses: false)) { pulse = true }
        }
        .accessibilityHidden(true)
    }
}

struct StatusView: View {
    let title: String
    let message: String
    var systemImage = "exclamationmark.triangle"
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        ContentUnavailableView {
            Label(title, systemImage: systemImage)
        } description: {
            Text(message)
        } actions: {
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
            }
        }
    }
}

struct SkeletonGrid: View {
    var count = 12
    private let columns = [GridItem(.adaptive(minimum: 150, maximum: 260), spacing: 8)]
    @State private var dim = false

    var body: some View {
        LazyVGrid(columns: columns, spacing: 8) {
            ForEach(0..<count, id: \.self) { _ in
                RoundedRectangle(cornerRadius: Theme.tileRadius, style: .continuous)
                    .fill(Color(.secondarySystemBackground))
                    .aspectRatio(1, contentMode: .fit)
                    .opacity(dim ? 0.5 : 1)
            }
        }
        .onAppear { withAnimation(.easeInOut(duration: 0.9).repeatForever()) { dim = true } }
        .accessibilityLabel("Loading")
    }
}

struct AuthorRow: View {
    let video: Video
    var dark = false

    var body: some View {
        HStack(spacing: 10) {
            AsyncImage(url: video.author.avatar) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                Text(String(video.author.name.prefix(1)).uppercased())
                    .font(.headline)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(dark ? Color.white.opacity(0.2) : Color(.secondarySystemBackground))
            }
            .frame(width: 40, height: 40)
            .clipShape(Circle())
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 3) {
                    Text(video.author.name).font(.system(size: 15, weight: .bold)).lineLimit(1)
                    if video.author.verified {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.system(size: 14))
                            .foregroundStyle(.white, Theme.accent)
                            .accessibilityLabel("Verified")
                    }
                }
                Text("@\(video.author.handle) · \(Format.timeAgo(video.createdAt))")
                    .font(.system(size: 14))
                    .foregroundStyle(dark ? Color.white.opacity(0.75) : .secondary)
                    .lineLimit(1)
            }
        }
    }
}

struct StatsRow: View {
    let video: Video
    var dark = false

    var body: some View {
        HStack(spacing: 18) {
            stat("heart.fill", video.stats.likes, tint: Theme.like, label: "likes")
            stat("arrow.2.squarepath", video.stats.retweets, label: "reposts")
            stat("bubble.right", video.stats.replies, label: "replies")
            if video.stats.views > 0 { stat("eye", video.stats.views, label: "views") }
        }
        .font(.system(size: 14).monospacedDigit())
        .foregroundStyle(dark ? Color.white.opacity(0.85) : .secondary)
    }

    private func stat(_ icon: String, _ n: Int, tint: Color? = nil, label: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: icon).foregroundStyle(tint ?? (dark ? Color.white.opacity(0.85) : .secondary))
            Text(Format.compact(n))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(Format.compact(n)) \(label)")
    }
}
