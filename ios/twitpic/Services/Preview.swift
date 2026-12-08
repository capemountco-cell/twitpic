import AVFoundation
import CoreGraphics

/// Picks the one grid tile that should play its silent preview.
enum PreviewPicker {
    /// The tile at least `minVisible` on screen whose centre is nearest the viewport's centre.
    static func pick(frames: [String: CGRect], viewport: CGRect, minVisible: CGFloat = 0.6) -> String? {
        var best: (id: String, distance: CGFloat)?
        for (id, frame) in frames where frame.height > 0 && frame.width > 0 {
            let visible = frame.intersection(viewport)
            guard !visible.isNull else { continue }
            let fraction = (visible.width * visible.height) / (frame.width * frame.height)
            guard fraction >= minVisible else { continue }
            let dx = frame.midX - viewport.midX, dy = frame.midY - viewport.midY
            let distance = dx * dx + dy * dy
            // Ties go to the earlier id so the choice doesn't flicker.
            if best == nil || distance < best!.distance || (distance == best!.distance && id < best!.id) {
                best = (id, distance)
            }
        }
        return best?.id
    }
}

/// Audio session modes: silent previews mix with other apps' audio; sound uses .playback.
enum AudioSession {
    static func usePreviews() {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
    }

    /// Play sound even with the ring/silent switch off, like other video apps.
    static func useSound() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback)
        try? session.setActive(true)
    }
}
