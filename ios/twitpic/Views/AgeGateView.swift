import SwiftUI

/// First launch: asks once whether the viewer is 18 or older, in a white sheet over the app.
/// Adults get sensitive and 18+ videos on; everyone else keeps safe videos only.
struct AgeGateView: View {
    var onAnswer: (_ adult: Bool) -> Void

    private let ink = Color(red: 0.06, green: 0.08, blue: 0.10)
    private let body2 = Color(red: 0.23, green: 0.27, blue: 0.32)
    private let link = Color(red: 0.11, green: 0.47, blue: 0.75)

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.opacity(0.55).ignoresSafeArea()
            sheet
                .overlay(alignment: .top) {
                    PlayMascot()
                        .frame(width: 150, height: 150)
                        .offset(y: -78)
                        .accessibilityHidden(true)
                }
        }
        .presentationBackground(.clear)
        .interactiveDismissDisabled()
    }

    private var sheet: some View {
        VStack(spacing: 14) {
            Text("Before you watch")
                .font(.system(size: 28, weight: .heavy))
                .foregroundStyle(ink)
                .accessibilityAddTraits(.isHeader)
            Text("Some videos on xvideo are age-restricted: nudity, sexual content, violence and shocking footage. By entering you confirm you are 18 or older, or the age of majority where you live.")
                .font(.system(size: 16))
                .lineSpacing(3)
                .foregroundStyle(body2)
            Button { onAnswer(true) } label: {
                Text("I'm 18 or older")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(Capsule().fill(Theme.accent))
            }
            .padding(.top, 14)
            Button { onAnswer(false) } label: {
                Text("I'm under 18: safe videos only")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(link)
                    .frame(minHeight: 44)
                    .padding(.horizontal, 16)
                    .contentShape(Rectangle())
            }
        }
        .buttonStyle(.plain)
        .multilineTextAlignment(.center)
        .padding(.horizontal, 24)
        .padding(.top, 104)
        .padding(.bottom, 12)
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity)
        .background(
            UnevenRoundedRectangle(topLeadingRadius: 32, topTrailingRadius: 32)
                .fill(.white)
                .ignoresSafeArea(edges: .bottom)
        )
        .overlay(alignment: .topLeading) {
            Badge18().frame(width: 56, height: 56).padding(24)
        }
        .environment(\.colorScheme, .light)
    }
}

/// xvideo's play tile with a coin, peeking over the top of the sheet.
private struct PlayMascot: View {
    private let ink = Color(red: 0.06, green: 0.08, blue: 0.10)
    var body: some View {
        ZStack {
            ZStack {
                RoundedRectangle(cornerRadius: 30, style: .continuous)
                    .fill(Theme.accent)
                    .overlay(RoundedRectangle(cornerRadius: 30, style: .continuous).stroke(ink, lineWidth: 4))
                    .frame(width: 114, height: 106)
                Capsule().fill(.white.opacity(0.35))
                    .frame(width: 44, height: 12)
                    .offset(x: -23, y: -39)
                PlayTriangle()
                    .fill(.white)
                    .overlay(PlayTriangle().stroke(ink, style: StrokeStyle(lineWidth: 4, lineJoin: .round)))
                    .frame(width: 40, height: 46)
                    .offset(x: 9)
            }
            .rotationEffect(.degrees(-8))
            ZStack {
                Circle().fill(Theme.coin)
                Circle().stroke(ink, lineWidth: 4)
                Circle().stroke(ink, lineWidth: 3).frame(width: 10, height: 10)
            }
            .frame(width: 28, height: 28)
            .offset(x: 53, y: -39)
        }
    }
}

private struct PlayTriangle: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

/// The 18+ sign: a blue octagon.
private struct Badge18: View {
    var body: some View {
        Octagon()
            .fill(Theme.accent)
            .overlay(Text("18+").font(.system(size: 20, weight: .heavy)).foregroundStyle(.white))
            .accessibilityElement()
            .accessibilityLabel("18 plus")
    }
}

private struct Octagon: Shape {
    func path(in r: CGRect) -> Path {
        let c = min(r.width, r.height) * 0.29
        var p = Path()
        p.move(to: CGPoint(x: r.minX + c, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX - c, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY + c))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - c))
        p.addLine(to: CGPoint(x: r.maxX - c, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX + c, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY - c))
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + c))
        p.closeSubpath()
        return p
    }
}
