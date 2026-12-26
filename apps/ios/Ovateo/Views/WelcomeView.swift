import SwiftUI

struct Wordmark: View {
    var size: CGFloat = 28
    var body: some View {
        HStack(spacing: size * 0.10) {
            Canvas { context, rect in
                let scale = rect.width / 32
                var path = Path()
                for (x, y, a, b) in [(6,12,4,21), (16,4,10,29), (22,7,18,25), (28,13,26,20)] {
                    path.move(to: CGPoint(x: CGFloat(x) * scale, y: CGFloat(y) * scale))
                    path.addLine(to: CGPoint(x: CGFloat(a) * scale, y: CGFloat(b) * scale))
                }
                context.stroke(path, with: .foreground, style: StrokeStyle(lineWidth: 4.5 * scale, lineCap: .round))
            }
            .frame(width: size, height: size)
            Text(verbatim: "Ovateo").font(.system(size: size, weight: .bold)).tracking(-size * 0.066)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("Ovateo")
    }
}

struct WelcomeView: View {
    let confirming: Bool
    @Environment(Session.self) private var session
    @Environment(\.verticalSizeClass) private var heightClass
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var photo = 0
    @State private var social = SocialLogin()
    private let images = ["mira-vale", "yuna-park", "atelier-kobalt"]
    private let titles = ["Deine Creator.\nGanz nah.", "Neue Perspektiven.\nJeden Tag.", "Mittendrin.\nVon Anfang an."]

    @ViewBuilder private var extraActions: some View {
        Button("Mitglied werden") { session.signInPage = .register }
            .accessibilityIdentifier("join").frame(minHeight: 44)
        Spacer(minLength: 12)
        Button("Link einfügen") { session.signInPage = .paste }.frame(minHeight: 44)
            .accessibilityLabel("Anmeldelink aus E-Mail einfügen")
    }
    var body: some View {
        GeometryReader { geometry in
            let compact = heightClass == .compact
            ZStack {
                Color.black.ignoresSafeArea()
                Image(images[photo]).resizable().scaledToFill()
                    .frame(width: geometry.size.width, height: geometry.size.height + geometry.safeAreaInsets.top + geometry.safeAreaInsets.bottom)
                    .clipped().accessibilityHidden(true).ignoresSafeArea()
                    .offset(y: (geometry.safeAreaInsets.bottom - geometry.safeAreaInsets.top) / 2)
                    .frame(width: geometry.size.width, height: geometry.size.height)
                LinearGradient(stops: [
                    .init(color: .black.opacity(0.44), location: 0),
                    .init(color: .clear, location: 0.27),
                    .init(color: .black.opacity(0.14), location: 0.40),
                    .init(color: .black.opacity(0.86), location: 0.72),
                    .init(color: Color(white: 0.04), location: 1)
                ], startPoint: .top, endPoint: .bottom)
                .allowsHitTesting(false).ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: compact ? 12 : 20) {
                        Wordmark(size: compact ? 24 : 32)
                        Spacer(minLength: compact ? 8 : geometry.size.height * 0.12)
                        if !compact && !confirming {
                            HStack(spacing: 6) {
                                ForEach(images.indices, id: \.self) { index in
                                    Capsule().fill(.white.opacity(photo == index ? 1 : 0.42))
                                        .frame(width: photo == index ? 26 : 7, height: 6)
                                }
                            }
                            .animation(.easeInOut(duration: 0.22), value: photo)
                            .accessibilityHidden(true)
                        }
                        Text(confirming ? "Fast geschafft." : titles[photo])
                            .font(.system(size: typeSize.isAccessibilitySize ? 54 : compact ? 34 : 47, weight: .bold))
                            .tracking(-1.8).lineSpacing(-3).minimumScaleFactor(0.76)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        Text(confirming ? "Bestätige deine Anmeldung, um fortzufahren." : "Folge deinen Lieblingscreators, entdecke neue Beiträge und bleib im Gespräch.")
                            .font(.body).foregroundStyle(.white.opacity(0.86))
                            .fixedSize(horizontal: false, vertical: true)
                        VStack(spacing: 10) {
                            if confirming {
                                Button("Code eingeben") {
                                    session.signInPage = .code
                                }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                                Button("Mit Passkey bestätigen") { social.start(.passkey, session: session) }.frame(minHeight: 44)
                                Button("Abmelden") { Task { await session.logout() } }
                                    .frame(maxWidth: .infinity, minHeight: 44)
                            } else {
                                ForEach([SocialLogin.Method.apple, .google], id: \.self) { provider in
                                    Button { social.start(provider, session: session) } label: {
                                        HStack(spacing: 10) {
                                            if provider == .apple { Image(systemName: "apple.logo").font(.title3) }
                                            else { Image("Google").renderingMode(.original).resizable().frame(width: 20, height: 20) }
                                            Text(provider == .apple ? "Mit Apple fortfahren" : "Mit Google fortfahren")
                                        }
                                        .frame(maxWidth: .infinity, minHeight: 51)
                                        .background(.white, in: Capsule()).foregroundStyle(.black)
                                    }.accessibilityIdentifier(provider == .apple ? "login-apple" : "login-google")
                                }
                                Button { session.signInPage = .email } label: {
                                    Label("Mit E-Mail anmelden", systemImage: "envelope")
                                        .frame(maxWidth: .infinity, minHeight: 51)
                                        .background(.white.opacity(0.13), in: Capsule())
                                        .overlay(Capsule().stroke(.white.opacity(0.35)))
                                }.accessibilityIdentifier("login")
                                Button("Mit Passkey anmelden", systemImage: "person.badge.key") {
                                    social.start(.passkey, session: session)
                                }.font(.subheadline.weight(.semibold)).frame(minHeight: 40)
                                ViewThatFits(in: .horizontal) {
                                    HStack { extraActions }
                                    VStack { extraActions }
                                }.font(.subheadline.weight(.medium)).padding(.top, 3)
                            }
                        }
                        .font(.headline).buttonStyle(.plain).disabled(social.busy)
                        .overlay { if social.busy { ProgressView().padding().background(.ultraThinMaterial, in: Circle()) } }
                    }
                    .frame(maxWidth: 490, minHeight: max(0, geometry.size.height - 44), alignment: .leading)
                    .padding(.horizontal, 26).padding(.top, 26).padding(.bottom, 18)
                    .frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
                .simultaneousGesture(DragGesture(minimumDistance: 36).onEnded { value in
                    guard !confirming, abs(value.translation.width) > abs(value.translation.height) else { return }
                    withAnimation { photo = (photo + (value.translation.width < 0 ? 1 : 2)) % images.count }
                })
            }
        }
        .foregroundStyle(.white).preferredColorScheme(.dark)
    }
}
