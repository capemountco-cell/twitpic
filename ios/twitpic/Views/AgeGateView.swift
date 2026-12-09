import SwiftUI

/// First launch: asks once whether the viewer is 18 or older. Adults get sensitive and 18+ videos
/// on; everyone else keeps safe videos only. Settings can change either later.
struct AgeGateView: View {
    var onAnswer: (_ adult: Bool) -> Void

    var body: some View {
        VStack(spacing: 22) {
            ScrollView {
                VStack(spacing: 22) {
                    Text("18+")
                        .font(.system(size: 22, weight: .heavy))
                        .foregroundStyle(Theme.accent)
                        .frame(width: 64, height: 64)
                        .overlay(Circle().stroke(Theme.accent, lineWidth: 2))
                        .accessibilityHidden(true)
                    Text("Before you watch")
                        .font(.system(size: 28, weight: .bold))
                        .accessibilityAddTraits(.isHeader)
                    Text("xvideo shows trending videos from X, and some of them are age-restricted: nudity, sexual content, violence and shocking footage. By entering you confirm you are at least 18, or the age of majority where you live, and agree to see that content.")
                        .font(.system(size: 17))
                        .lineSpacing(4)
                        .foregroundStyle(Color(red: 0.77, green: 0.78, blue: 0.80))
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.top, 72)
            }
            .scrollBounceBehavior(.basedOnSize)

            VStack(spacing: 12) {
                Button { onAnswer(true) } label: {
                    Text("I'm 18 or older: Enter")
                        .font(.system(size: 17, weight: .bold))
                        .foregroundStyle(.black)
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .background(Capsule().fill(.white))
                }
                Button { onAnswer(false) } label: {
                    Text("I'm under 18: Safe videos only")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .overlay(Capsule().stroke(Color(red: 0.33, green: 0.39, blue: 0.44), lineWidth: 1))
                        .contentShape(Capsule())
                }
                Text("You can change this any time in Settings.")
                    .font(.system(size: 13))
                    .foregroundStyle(Color(red: 0.55, green: 0.60, blue: 0.65))
                    .multilineTextAlignment(.center)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 20)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.ignoresSafeArea())
        .foregroundStyle(.white)
        .interactiveDismissDisabled()
    }
}
