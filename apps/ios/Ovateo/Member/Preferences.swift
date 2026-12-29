import PhotosUI
import SwiftUI

enum ProfileDate {
  static let calendar: Calendar = {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(secondsFromGMT: 0)!
    return cal
  }()
  static func parse(_ text: String) -> Date? {
    guard text.count == 10 else { return nil }
    let parts = text.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
      let value = calendar.date(
        from: DateComponents(year: parts[0], month: parts[1], day: parts[2])),
      string(value) == text
    else { return nil }
    return value
  }
  static func string(_ date: Date) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }
  static func label(_ text: String) -> String {
    guard let date = parse(text) else { return text }
    let format = DateFormatter()
    format.locale = Locale(identifier: "de_CH")
    format.calendar = calendar
    format.timeZone = calendar.timeZone
    format.dateStyle = .long
    return format.string(from: date)
  }
}

struct ProfileDraft: Equatable {
  var name: String
  var country: String
  var zone: String
  var birthday: Date?
  var theme: String
  var language: String

  init(_ data: Record) {
    name = data["display_name"].string
    country = data["country"].string
    zone = data["time_zone"].string
    birthday = ProfileDate.parse(data["birth_date"].string)
    theme = data["color_mode"].string.nonempty ?? "auto"
    language = data["locale"].string.nonempty ?? "de"
  }
  var displayName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
  func patch(from original: Self, appearance: Bool) -> [String: Any] {
    var changed: [String: Any] = [:]
    if appearance {
      if theme != original.theme { changed["color_mode"] = theme }
      if language != original.language { changed["locale"] = language }
    } else {
      if !displayName.isEmpty && displayName != original.displayName {
        changed["display_name"] = displayName
      }
      if !country.isEmpty && country != original.country { changed["country"] = country }
      if !zone.isEmpty && zone != original.zone { changed["time_zone"] = zone }
      if let birthday, birthday != original.birthday {
        changed["birth_date"] = ProfileDate.string(birthday)
      }
    }
    return changed
  }
}

struct PreferenceScreen: View {
  let appearance: Bool
  @Environment(Session.self) private var session
  @State private var data: Record?
  @State private var issue: String?
  var body: some View {
    Group {
      if let data {
        ProfileForm(data: data, appearance: appearance)
      } else if let issue {
        Retry(error: issue) { await load() }
      } else {
        ProgressView()
      }
    }.task { if data == nil { await load() } }
  }
  private func load() async {
    issue = nil
    do { data = try await session.api.record("/me") } catch {
      if !Task.isCancelled { issue = error.localizedDescription }
    }
  }
}

private struct Choice: Identifiable, Hashable {
  let id: String
  let title: String
  var detail: String = ""
  static let locale = Locale(identifier: "de_CH")
  static let countries: [Self] = Locale.Region.isoRegions.map(\.identifier)
    .filter { $0.count == 2 && $0 != "ZZ" && $0 != "XA" && $0 != "XB" }
    .map { Self(id: $0, title: locale.localizedString(forRegionCode: $0) ?? $0) }
    .sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
  static let zones: [Self] = {
    let here = TimeZone.current.identifier
    let identifiers = Set(TimeZone.knownTimeZoneIdentifiers + ["UTC", here])
    return identifiers.compactMap { id -> Self? in
      guard let zone = TimeZone(identifier: id) else { return nil }
      let off = zone.secondsFromGMT() / 60
      let suffix = String(
        format: "UTC%@%02d:%02d", off < 0 ? "−" : "+", abs(off) / 60, abs(off) % 60)
      let city =
        id.split(separator: "/").last.map(String.init)?.replacingOccurrences(of: "_", with: " ")
        ?? id
      return Self(
        id: id, title: id == "Europe/Zurich" ? "Zürich" : city, detail: id + " · " + suffix)
    }.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
  }()
  static let languages = ["de", "en", "fr", "it", "es", "pt", "nl"].map { id in
    let language = Locale(identifier: id)
    return Self(
      id: id, title: locale.localizedString(forLanguageCode: id) ?? id,
      detail: language.localizedString(forLanguageCode: id)?.capitalized(with: language) ?? "")
  }
}

private struct ChoiceRow: View {
  let title: String
  let icon: String
  let options: [Choice]
  @Binding var value: String
  var suggested: String?
  var body: some View {
    NavigationLink {
      ChoiceList(title: title, options: options, value: $value, suggested: suggested)
    } label: {
      LabeledContent {
        Text(options.first { $0.id == value }?.title ?? value.nonempty ?? "Auswählen").lineLimit(2)
      } label: {
        Label(title, systemImage: icon)
      }
    }
    #if os(macOS)
    .buttonStyle(.plain).foregroundStyle(Color.ovateo)
    #endif
  }
}

private struct ChoiceList: View {
  let title: String
  let options: [Choice]
  @Binding var value: String
  let suggested: String?
  @Environment(\.dismiss) private var dismiss
  @State private var query = ""
  var body: some View {
    let shown =
      query.isEmpty
      ? options
      : options.filter {
        ($0.title + " " + $0.detail + " " + $0.id).localizedStandardContains(query)
      }
    List {
      if query.isEmpty, let choice = options.first(where: { $0.id == suggested }) {
        Section("Auf diesem Gerät") { row(choice) }
      }
      Section { ForEach(shown) { row($0) } }
    }
    .searchable(
      text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Suchen"
    )
    .overlay { if shown.isEmpty { ContentUnavailableView.search(text: query) } }
    .navigationTitle(title)
  }
  private func row(_ choice: Choice) -> some View {
    Button {
      value = choice.id
      dismiss()
    } label: {
      HStack {
        VStack(alignment: .leading, spacing: 3) {
          Text(choice.title).foregroundStyle(.primary)
          if !choice.detail.isEmpty && choice.detail != choice.title {
            Text(choice.detail).font(.caption).foregroundStyle(.secondary)
          }
        }
        Spacer()
        if value == choice.id { Image(systemName: "checkmark").foregroundStyle(Color.ovateo) }
      }.contentShape(Rectangle())
    }.buttonStyle(.plain).accessibilityAddTraits(value == choice.id ? .isSelected : [])
  }
}

struct ProfileForm: View {
  let appearance: Bool
  @Environment(Session.self) private var session
  @State private var source: Record
  @State private var draft: ProfileDraft
  @State private var photo: PhotosPickerItem?
  @State private var preview: UIImage?
  @State private var clear = false
  @State private var originalImageID: String?
  @State private var preparing = false
  @State private var saving = false
  @State private var saved = false
  @State private var issue: String?
  @State private var zoom = 100.0
  @State private var x = 50.0
  @State private var y = 50.0
  @FocusState private var editing: Bool
  init(data: Record, appearance: Bool) {
    self.appearance = appearance
    _source = State(initialValue: data)
    _draft = State(initialValue: ProfileDraft(data))
  }
  private var original: ProfileDraft { ProfileDraft(source) }
  private var changes: [String: Any] { draft.patch(from: original, appearance: appearance) }
  private var dirty: Bool { !changes.isEmpty || preview != nil || clear }
  private var invalidName: Bool {
    !appearance && draft.name != original.name
      && (draft.displayName.isEmpty || draft.displayName.utf16.count > 80)
  }
  private var disabled: Bool { !dirty || invalidName || preparing || saving }
  private var scheme: ColorScheme? {
    draft.theme == "dark" ? .dark : draft.theme == "light" ? .light : nil
  }
  var body: some View {
    preferences
    .interactiveDismissDisabled(saving)
    .navigationTitle(appearance ? "Darstellung & Sprache" : "Profil bearbeiten")
    .navigationBarTitleDisplayMode(.inline)
    .scrollDismissesKeyboard(.interactively).disabled(saving)
    #if os(iOS)
    .toolbar {
      ToolbarItem(placement: .confirmationAction) {
        if saving {
          ProgressView()
        } else {
          Button("Speichern") {
            editing = false
            Task { await save() }
          }.disabled(disabled)
            .accessibilityIdentifier("save-profile")
        }
      }
    }
    #endif
    .preferredColorScheme(scheme)
    .onChange(of: draft) { _, _ in if dirty { saved = false } }
    .task(id: photo) { if let photo { await show(photo) } }
    .problem($issue)
  }

  @ViewBuilder private var preferences: some View {
    #if os(macOS)
    GeometryReader { proxy in
      let wide = proxy.size.width >= 685 && !appearance
      let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 22)) :
        AnyLayout(VStackLayout(alignment: .leading, spacing: 20))
      ScrollView {
        layout {
          if !appearance {
            VStack(spacing: 12) { pictureSection }
              .frame(width: wide ? 216 : nil)
              .padding(16).background(Color.ovateo.opacity(0.045), in: .rect(cornerRadius: 16))
          }
          VStack(alignment: .leading, spacing: 18) {
            if appearance {
              Text("Erscheinungsbild").font(.title3.bold())
              HStack(spacing: 12) {
                mode("auto", "System", "circle.lefthalf.filled")
                mode("light", "Hell", "sun.max.fill")
                mode("dark", "Dunkel", "moon.fill")
              }
              Divider()
              Picker("Sprache", selection: $draft.language) {
                ForEach(Choice.languages) { choice in Text(choice.title).tag(choice.id) }
              }.frame(maxWidth: 380)
              HStack {
                Text("Sprache der App")
                LanguageMenu()
              }
            } else {
              personalSection
            }
            feedback
            HStack {
              Spacer()
              Button("Speichern") {
                editing = false
                Task { await save() }
              }.disabled(disabled).buttonStyle(.borderedProminent).keyboardShortcut("s")
                .accessibilityIdentifier("save-profile")
            }
          }.frame(maxWidth: .infinity, alignment: .leading)
        }.padding(18)
      }
    }
    #else
    List {
      if appearance {
        appearanceSections
      } else {
        pictureSection
        personalSection
      }
      feedback
    }
    #endif
  }
  @ViewBuilder private var feedback: some View {
      if saved && !dirty {
        Label("Änderungen gespeichert", systemImage: "checkmark.circle.fill").foregroundStyle(
          .green
        )
        .accessibilityIdentifier("settings-saved")
      }
      if dirty {
        Button("Änderungen verwerfen", role: .destructive) { reset() }
      }

  }
  @ViewBuilder private var appearanceSections: some View {
    Section("Erscheinungsbild") {
      HStack(spacing: 12) {
        mode("auto", "System", "circle.lefthalf.filled")
        mode("light", "Hell", "sun.max.fill")
        mode("dark", "Dunkel", "moon.fill")
      }.padding(.vertical, 4)
    }
    Section {
      ChoiceRow(
        title: "Sprache", icon: "globe", options: Choice.languages, value: $draft.language,
        suggested: Locale.preferredLanguages.first.map { String($0.prefix(2)) })
    } footer: {
      Text(
        "Gilt für dein Ovateo-Konto und verfügbare Übersetzungen der Creator. Die App-Menüs sind auf Deutsch."
      )
    }
  }
  private func mode(_ key: String, _ name: String, _ icon: String) -> some View {
    let selected = key == draft.theme
    return Button {
      draft.theme = key
    } label: {
      VStack(spacing: 8) {
        #if os(macOS)
        AppearanceSample(mode: key)
        #else
        Image(systemName: icon).font(.title2)
        #endif
        Text(name).font(.subheadline.weight(.medium))
        Image(systemName: selected ? "checkmark.circle.fill" : "circle").foregroundStyle(
          selected ? Color.ovateo : .secondary)
      }
      .frame(maxWidth: .infinity).padding(.vertical, 12)
      .background(
        selected ? Color.ovateo.opacity(0.09) : Color.clear,
        in: RoundedRectangle(cornerRadius: 15)
      )
      .overlay(
        RoundedRectangle(cornerRadius: 15).strokeBorder(selected ? Color.ovateo : Color.primary.opacity(0.16), lineWidth: selected ? 1.5 : 1))
    }.buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
  }
  private var pictureSection: some View {
    Section {
      VStack(spacing: 12) {
        ZStack {
          if let preview {
            FittedPhoto(image: preview, crop: .init(x: x, y: y, zoom: zoom))
          } else {
            Picture(
              photo: clear ? nil : try? source["avatar"].decode(Photo.self),
              initials: draft.name.nonempty ?? "Ovateo")
          }
          if preparing { ProgressView() }
        }.frame(width: 128, height: 128).clipShape(Circle())
        PhotosPicker(selection: $photo, matching: .images) {
          Label("Foto auswählen", systemImage: "photo.on.rectangle")
        }.buttonStyle(.bordered).buttonBorderShape(.capsule).disabled(preparing)
      }.frame(maxWidth: .infinity).padding(.vertical, 8)
      if let preview {
        adjustment("Vergrösserung", "magnifyingglass", $zoom, 100...400)
        if zoom > 100 || preview.size.width > preview.size.height {
          adjustment("Horizontal", "arrow.left.and.right", $x, 0...100)
        }
        if zoom > 100 || preview.size.height > preview.size.width {
          adjustment("Vertikal", "arrow.up.and.down", $y, 0...100)
        }
        Button("Auswahl zurücksetzen") { resetPicture() }
      } else if source["avatar"].exists {
        if !clear, let id = source["avatar"]["media_id"].string.nonempty {
          Button("Bildausschnitt anpassen", systemImage: "crop") {
            Task { await adjustExisting(id) }
          }
          .disabled(preparing)
        }
        Button(
          clear ? "Entfernen rückgängig machen" : "Foto entfernen", role: clear ? nil : .destructive
        ) {
          clear.toggle()
        }
      }
    }
  }
  private func adjustment(
    _ name: String, _ icon: String, _ binding: Binding<Double>, _ range: ClosedRange<Double>
  ) -> some View {
    VStack(alignment: .leading) {
      Label(name, systemImage: icon).font(.subheadline)
      Slider(value: binding, in: range, step: 1).accessibilityLabel(name)
    }
  }
  @ViewBuilder private var personalSection: some View {
    #if os(macOS)
    Text("Persönliche Angaben").font(.title3.bold())
    personalFields
    Divider()
    Text("Region").font(.title3.bold())
    regionFields
    #else
    Section("Persönliche Angaben") { personalFields }
    Section("Region") { regionFields }
    #endif
  }
  @ViewBuilder private var personalFields: some View {
      LabeledContent("E-Mail", value: source["email"].string).privacySensitive().textSelection(
        .enabled)
      if source["email_verified"].exists {
        Label(
          source["email_verified"].bool ? "E-Mail-Adresse bestätigt" : "Bestätigung ausstehend",
          systemImage: source["email_verified"].bool ? "checkmark.seal.fill" : "clock"
        )
        .font(.footnote).foregroundStyle(.secondary)
      }
      LabeledContent("Anzeigename") {
        TextField("Name", text: $draft.name).textContentType(.name).multilineTextAlignment(
          .trailing
        ).focused($editing)
      }
      if invalidName {
        Text("Bitte gib einen Namen mit 1 bis 80 Zeichen ein.").font(.footnote).foregroundStyle(
          .red)
      }
      if let date = draft.birthday {
        DatePicker(
          "Geburtsdatum",
          selection: Binding(get: { draft.birthday ?? date }, set: { draft.birthday = $0 }),
          in: dateRange, displayedComponents: .date
        )
        .environment(\.timeZone, ProfileDate.calendar.timeZone)
        .environment(\.calendar, ProfileDate.calendar)
        .environment(\.locale, Locale(identifier: "de_CH")).privacySensitive()
        if draft.birthday != original.birthday {
          Button("Geburtsdatum zurücksetzen") { draft.birthday = original.birthday }
        }
      } else {
        Button("Geburtsdatum hinzufügen", systemImage: "calendar.badge.plus") {
          showingBirthday = true
        }
        .sheet(isPresented: $showingBirthday) { birthdayPicker }
      }
  }
  @ViewBuilder private var regionFields: some View {
      ChoiceRow(
        title: "Land", icon: "globe.europe.africa", options: Choice.countries,
        value: $draft.country, suggested: Locale.current.region?.identifier)
      ChoiceRow(
        title: "Zeitzone", icon: "clock", options: Choice.zones, value: $draft.zone,
        suggested: TimeZone.current.identifier)
  }
  @State private var showingBirthday = false
  @State private var possibleDate =
    ProfileDate.calendar.date(byAdding: .year, value: -18, to: Date()) ?? Date()
  private var dateRange: ClosedRange<Date> {
    let latest = ProfileDate.calendar.date(byAdding: .year, value: -16, to: Date()) ?? Date()
    return (ProfileDate.parse("1900-01-01") ?? .distantPast)...latest
  }
  private var birthdayPicker: some View {
    NavigationStack {
      DatePicker(
        "Geburtsdatum", selection: $possibleDate, in: dateRange, displayedComponents: .date
      )
      #if os(iOS)
      .datePickerStyle(.wheel)
      #endif
      .labelsHidden().privacySensitive()
      .environment(\.timeZone, ProfileDate.calendar.timeZone).environment(
        \.calendar, ProfileDate.calendar
      )
      .environment(\.locale, Locale(identifier: "de_CH"))
      .navigationTitle("Geburtsdatum").navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Abbrechen") { showingBirthday = false }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Übernehmen") {
            draft.birthday = possibleDate
            showingBirthday = false
          }
        }
      }
    }.presentationDetents([.medium])
  }
  private func adjustExisting(_ id: String) async {
    guard !preparing else { return }
    preparing = true
    defer { preparing = false }
    do {
      let crop = source["avatar"]["crop"]
      let image = try await session.api.image("/v1/images/" + id.segment + "/display")
      originalImageID = id
      preview = image
      x = crop["x"].raw as? Double ?? 50
      y = crop["y"].raw as? Double ?? 50
      zoom = crop["zoom"].raw as? Double ?? 100
      saved = false
    } catch { issue = error.localizedDescription }
  }
  private func resetPicture() {
    originalImageID = nil
    photo = nil
    clear = false
    preview = nil
    x = 50
    y = 50
    zoom = 100
  }
  private func reset() {
    draft = original
    saved = false
    resetPicture()
  }
  private func show(_ item: PhotosPickerItem) async {
    preparing = true
    defer { preparing = false }
    do {
      guard let bytes = try await item.loadTransferable(type: Data.self),
        let image = UIImage(data: bytes)
      else { throw APIError.unexpected }
      let thumbnail =
        await image.byPreparingThumbnail(ofSize: CGSize(width: 1400, height: 1400)) ?? image
      try Task.checkCancellation()
      originalImageID = nil
      preview = thumbnail
      clear = false
      saved = false
      x = 50
      y = 50
      zoom = 100
    } catch {
      if !Task.isCancelled {
        issue = "Dieses Bild konnte nicht geladen werden."
        photo = nil
      }
    }
  }
  private func save() async {
    guard !disabled else { return }
    saving = true
    defer { saving = false }
    do {
      var fields = changes
      if let preview {
        if let originalImageID {
          fields["avatar_media_id"] = originalImageID
        } else {
          fields["avatar_media_id"] = try await session.api.uploadPhoto(preview)
        }
        fields["avatar_crop"] = ["x": Int(x), "y": Int(y), "zoom": Int(zoom)]
      } else if clear {
        fields["avatar_media_id"] = NSNull()
      }
      source = try await session.savePreferences(fields)
      reset()
      saved = true
      #if os(iOS)
      UINotificationFeedbackGenerator().notificationOccurred(.success)
      #else
      NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
      #endif
    } catch { issue = error.localizedDescription }
  }
}

/// Each row reads its own summary so an unavailable service cannot blank the account.
struct AccountLink: View {
  let item: MemberLink
  @Environment(Session.self) private var session
  @State private var summary: String?
  private var section: String { item.path.split(separator: "/").last.map(String.init) ?? "" }
  private var detail: String? {
    guard let member = session.member else { return nil }
    switch section {
    case "profil": return member.displayName ?? "Foto und persönliche Angaben"
    case "darstellung":
      let mode =
        ["auto": "System", "light": "Hell", "dark": "Dunkel"][member.colorMode ?? "auto"]
        ?? "System"
      let language = Choice.languages.first { $0.id == member.locale }?.title
      return [mode, language].compactMap { $0 }.joined(separator: " · ")
    case "sicherheit":
      return (member.mfaMethods ?? []).isEmpty
        ? "Zusätzlicher Schutz aus" : "Zusätzlicher Schutz aktiv"
    default: return summary
    }
  }
  var body: some View {
    NavigationLink {
      AccountView(section: section).navigationTitle(item.name).navigationBarTitleDisplayMode(
        .inline)
    } label: {
      #if os(macOS)
      AccountTile(item: item, detail: detail)
      #else
      Label {
        VStack(alignment: .leading, spacing: 4) {
          Text(item.name)
          if let detail { Text(detail).font(.footnote).foregroundStyle(.secondary).lineLimit(2) }
        }.padding(.vertical, 3)
      } icon: {
        MemberIcon(symbol: item.icon)
      }
      #endif
    }
    #if os(macOS)
    .buttonStyle(.plain)
    #endif
    .accessibilityIdentifier("settings-" + section)
    .task(id: session.revision) { await readSummary() }
  }
  private func readSummary() async {
    do {
      switch section {
      case "benachrichtigungen":
        let result: NotificationOptions = try await session.api.get("/me/notification-prefs")
        let total = result.prefs.filter { $0.title != nil }.count
        let info = total == 1 ? "1 Kategorie" : "\(total) Kategorien"
        summary = (session.push.enabled ? "Push an" : "Push aus") + (total > 0 ? " · " + info : "")
      case "geraete":
        let list = try await session.api.record("/me/sessions?limit=10")
        summary = count(list, singular: "Sitzung", plural: "Sitzungen")
      case "zahlungsarten":
        let list = try await session.api.record("/me/payment-methods?limit=100")
        summary =
          list.items.isEmpty
          ? "Keine hinterlegt" : count(list, singular: "Zahlungsart", plural: "Zahlungsarten")
      case "datenschutz":
        let state = try await session.api.record("/me/deletion")
        summary = state["request"].exists ? "Löschung vorgemerkt" : "Einwilligung und Datenexport"
      default: break
      }
    } catch {
      if !Task.isCancelled { summary = "Beim Öffnen erneut laden" }
    }
  }
  private func count(_ list: Record, singular: String, plural: String) -> String {
    let value = list.items.count
    return "\(value)" + (list["next_cursor"].exists ? "+" : "") + " "
      + (value == 1 ? singular : plural)
  }
}
