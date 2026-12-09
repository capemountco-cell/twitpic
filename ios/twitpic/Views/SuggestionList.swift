import SwiftUI

/// Autocomplete rows above the search field. Tapping a row searches it; the arrow fills it in.
struct SuggestionList: View {
    let items: [String]
    let typed: String
    let onPick: (String) -> Void
    let onFill: (String) -> Void
    /// Plain rows in the page's own style (no card), where they replace the Recent list.
    var plain = false

    var body: some View {
        VStack(spacing: plain ? 8 : 0) {
            ForEach(items, id: \.self) { s in
                HStack(spacing: 0) {
                    Button { onPick(s) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "magnifyingglass")
                                .font(.system(size: plain ? 17 : 15, weight: .medium))
                                .foregroundStyle(plain ? .primary : .secondary)
                            label(for: s)
                                .lineLimit(1)
                            Spacer(minLength: 0)
                        }
                        .padding(.leading, plain ? 0 : 16)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Search \(s)")
                    Button { onFill(s) } label: {
                        Image(systemName: "arrow.up.left")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(.secondary)
                            .frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Fill in \(s)")
                }
            }
        }
        .padding(.vertical, plain ? 0 : 4)
        .background {
            if !plain {
                RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color(.secondarySystemBackground))
                RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color(.separator))
            }
        }
    }

    /// The typed part plain, the completion bold.
    private func label(for s: String) -> Text {
        let t = typed.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty, s.lowercased().hasPrefix(t.lowercased()) else {
            return Text(s).font(.system(size: 17))
        }
        let rest = String(s.dropFirst(t.count))
        return Text(String(s.prefix(t.count))).font(.system(size: 17))
            + Text(rest).font(.system(size: 17, weight: .bold))
    }
}
