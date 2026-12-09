import SwiftUI

/// A short notice at the top of the screen that fades on its own after two seconds.
@MainActor
@Observable
final class TopNotice {
    static let shared = TopNotice()
    static let duration: Duration = .seconds(2)

    private(set) var text: String?
    /// Changes with every notice, so the same text shown twice restarts the timer.
    private(set) var serial = 0
    private var hideTask: Task<Void, Never>?

    func show(_ text: String) {
        serial += 1
        withAnimation(.easeOut(duration: 0.3)) { self.text = text }
        hideTask?.cancel()
        hideTask = Task { [weak self] in
            try? await Task.sleep(for: Self.duration)
            guard !Task.isCancelled else { return }
            self?.hide()
        }
    }

    func hide() {
        hideTask?.cancel()
        withAnimation(.easeIn(duration: 0.45)) { text = nil }
    }

    /// What a link to a video that can't be shown says.
    static let unavailable = "This video was removed or is unavailable"
}

struct TopNoticeView: View {
    let notice: TopNotice

    var body: some View {
        if let text = notice.text {
            Button { notice.hide() } label: {
                HStack(spacing: 10) {
                    Image(systemName: "nosign")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(Color(red: 0.545, green: 0.596, blue: 0.647))
                    Text(text)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Color(red: 0.969, green: 0.976, blue: 0.976))
                        .multilineTextAlignment(.leading)
                }
                .padding(.vertical, 12)
                .padding(.leading, 14)
                .padding(.trailing, 18)
                .background(Color(red: 0.153, green: 0.173, blue: 0.188).opacity(0.96), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.12), lineWidth: 1))
                .shadow(color: .black.opacity(0.5), radius: 15, y: 10)
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .transition(.move(edge: .top).combined(with: .opacity))
            .accessibilityLabel(text)
            .accessibilityHint("Double-tap to dismiss")
            .onAppear { UIAccessibility.post(notification: .announcement, argument: text) }
        }
    }
}
