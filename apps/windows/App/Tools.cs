using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static readonly Dictionary<string, string> Labels = Read("Labels.tsv").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)
        .Select(x => x.Split('\t')).ToDictionary(x => x[0], x => x[1]);
    static string Label(string key) => Labels.TryGetValue(key, out string value) ? value : key.Length > 0 ? char.ToUpperInvariant(key[0]) + key.Substring(1).Replace('_', ' ') : "";
    static bool Matches(string value, string query) => query.Split(' ').All(part => value.IndexOf(part, StringComparison.CurrentCultureIgnoreCase) >= 0);
    static readonly Dictionary<string, string> Activities = new Dictionary<string, string>{
        {"/me/shipments","Lieferungen und Rückgaben"},{"/me/boxes","Mitgliederboxen"},
        {"/subscriptions","Mitgliedschaften"},{"/me/payments","Käufe"},{"/orders","Bestellungen"},
        {"/requests?as=fan","Anfragen"},{"/bookings?as=fan","Einzeltermine"},{"/group-sessions?as=fan","Gruppentermine"},
        {"/me/fan-pass","Fan-Pass"},{"/me/fan-referrals","Empfehlungen"},{"/me/split-income","Beteiligungen"},
        {"/me/partnerships?tab=brand&page=1","Kooperationen"},{"/me/partnerships?tab=creator&page=1","Bewerbungen"},

    };
    IEnumerable<(string Name, Action Open)> Targets()
    {
        yield return ("Entdecken", () => Discover());
        yield return ("Sponsoring", () => Market());
        yield return ("Vereinshefte", () => Magazines());
        yield return ("Hilfe", Help);
        if (user == null) { yield return ("Anmelden", () => SignIn()); yield return ("Registrieren", () => SignIn(true)); yield break; }
        yield return ("Übersicht", Home); yield return ("Bibliothek", () => Library()); yield return ("Leseliste", () => Library(true));
        yield return ("Mein Konto", Account); yield return ("Postfach", () => Inbox()); yield return ("Mitteilungen", Notices);
        yield return ("Mein Heft", () => Magazines(true));
        yield return ("Warenkorb", CartView); yield return ("Aktivitäten", Activity); yield return ("Team wechseln", Teams); yield return ("Creator-Studio", () => Studio());
        if (Areas.Any(x => x.Path == "/episodes/studio" && x.Visible(user))) yield return ("Live-Regie", LiveDirector);
        foreach (var e in Activities) yield return (e.Value, () => Records(e.Value, e.Key));
        foreach (var a in Areas.Where(x => x.Visible(user))) yield return (a.Name + "  ·  " + a.Group, () => Desk(a));
    }
    void Quick()
    {
        if (authenticating) return;
        Go("Schnellzugriff", p =>
        {
            Header(p, "Schnellzugriff", "Suche nach einer Funktion oder füge einen Ovateo-Link ein.");
            var q = Input(p, "Bereich oder Link", "", 1, 2000); q.Focus();
            var list = Put(p, new StackPanel());
            Action? first = null;
            void Fill()
            {
                list.Children.Clear(); first = null;
                if (q.Text.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || q.Text.StartsWith("/", StringComparison.Ordinal))
                {
                    first = () => Navigate(q.Text.Trim()); Put(list, Btn("Link öffnen", first, true)); return;
                }
                foreach (var target in Targets().Where(t => Matches(t.Name, q.Text)))
                {
                    var b = Btn(target.Name, target.Open, first == null); b.HorizontalContentAlignment = HorizontalAlignment.Left;
                    Put(list, b); first ??= target.Open;
                }
                if (first == null) LineOf(list, "Keine passende Funktion gefunden.");
            }
            q.TextChanged += (_, _) => Fill();
            q.KeyDown += (_, e) => { if (e.Key == Key.Return) { try { first?.Invoke(); } catch (Exception err) { Report(err); } } };
            Fill(); return Task.CompletedTask;
        });
    }
    void Navigate(string input)
    {
        var uri = Secure(input.StartsWith("/", StringComparison.Ordinal) ? Origin + input : input);
        if (uri.Host != "ovateo.com") throw new InvalidDataException("Bitte gib einen Ovateo-Link ein.");
        var path = uri.AbsolutePath.TrimEnd('/'); var parts = path.Trim('/').Split('/');
        if (parts.Length >= 2 && parts[0] == "c")
        {
            if (parts.Length == 4 && parts[2] == "vereinsheft")
            {
                var stand = uri.Query.TrimStart('?').Split('&').FirstOrDefault(x => x.StartsWith("stand=", StringComparison.Ordinal));
                Magazine(parts[1], parts[3], stand == null ? "" : Id(stand.Substring(6)));
            }
            else if (parts.Length == 4 && parts[2] == "serie") Episode(parts[1], Id(parts[3]));
            else if (parts.Length == 4 && parts[2] == "beitrag") Post(parts[1], parts[3]);
            else if (parts.Length == 5 && parts[2] == "forum") Thread("/creators/" + Id(parts[1]) + "/forums/" + Id(parts[3]) + "/threads/" + Id(parts[4]));
            else Creator(parts[1], parts.Length < 3 ? "Beiträge" : parts[2] switch { "forum" => "Forum", "chat" => "Chat", _ => "Angebote" });
            return;
        }
        if (parts.Length == 3 && parts[0] == "bibliothek")
        {
            if (!Member()) return;
            if (parts[1] == "kurs") { Course(Id(parts[2])); return; }
            if (parts[1] == "produkt") { Records("Produkt", "/products/" + Id(parts[2]) + "/delivery"); return; }
        }
        if (parts.Length == 3 && parts[0] == "hilfe") { Article(parts[2], api.Language); return; }
        if (parts.Length == 2 && parts[0] == "kit") { Records("Media-Kit", "/sponsoring/kit?handle=" + Id(parts[1])); return; }
        if (path == "/anmelden/link") { SignIn(); return; }
        switch (path)
        {
            case "": case "/uebersicht": Home(); return;
            case "/entdecken": Discover(); return;
            case "/hilfe": Help(); return;
            case "/anmelden": SignIn(); return;
            case "/registrieren": SignIn(true); return;
            case "/bibliothek": Library(); return;
            case "/leseliste": Library(true); return;
            case "/postfach": Inbox(); return;
            case "/mitteilungen": Notices(); return;
            case "/konto": Account(); return;
            case "/team": if (Member()) Teams(); return;
            case "/sponsoring": Market(); return;
            case "/admin": Studio(true); return;
            case "/studio": case "/start": case "/seite": Studio(); return;
        }
        if (!Member()) return;
        var labels = new Dictionary<string, string>{
            {"mitgliedschaften","Mitgliedschaften"},{"kaeufe","Käufe"},{"bestellungen","Bestellungen"},{"calls","Einzeltermine"},
            {"anfragen","Anfragen"},{"fan-pass","Fan-Pass"},{"beteiligungen","Beteiligungen"},{"empfehlen","Empfehlungen"},
            {"mein-heft","Mein Heft"},{"kooperationen","Kooperationen"},{"beitraege","Beiträge und Medien"},{"angebote","Produkte"},
            {"sammlungen","Sammlungen"},{"team","Team"},{"forum","Foren"},{"mitglieder","Mitglieder"},{"einnahmen","Zahlungen"},
            {"einstellungen","Profil und Vorgaben"},{"domain","Domains"},{"sprachen","Übersetzung"},{"design","Erscheinungsbild"},
            {"kurse","Kurse"},{"versand","Versand und Rückgabe"},{"auswertungen","Umsatz und Wachstum"},{"postfach","Creator-Postfach"}
        };
        if (labels.TryGetValue(parts.Last(), out var name))
            foreach (var target in Targets().Where(x => x.Name.Split('·')[0].Trim() == name && (parts[0] != "studio" || x.Name.Contains("·")))) { target.Open(); return; }
        throw new InvalidDataException("Für diesen Link gibt es noch keine Windows-Ansicht.");
    }
    void Help() => HelpList(api.Language);
    void HelpList(string language) => Go("Hilfe", p =>
    {
        var book = Data.Help.Value.Obj(language); Header(p, book.S("title"));
        Put(p, Btn("Über Ovateo für Windows", () => Go("Über Ovateo", info =>
        {
            Header(info, "Ovateo für Windows", "Version 2.1.0");
            var test = Card(info);
            Section(test, "Gespräche");
            var result = LineOf(test, "Der lokale Test prüft Ton und Bild mit Testdaten. Mikrofon und Kamera bleiben aus.", 14, false, Muted);
            Put(test, Do("Medientest starten", async () =>
            {
                result.Text = "Medientest läuft …";
                try
                {
                    using var engine = new CallEngine();
                    var report = await engine.Start(new { op = "check" }, info.Token);
                    result.Text = "Ton (Opus)   " + (report.Flag("audio") ? "✓ Bestanden" : "Fehler") + "     Bild (VP8)   " + (report.Flag("video") ? "✓ Bestanden" : "Fehler");
                }
                catch (Exception) when (!info.Token.IsCancellationRequested)
                {
                    result.Text = "Der Medienprozess konnte nicht gestartet werden. Er benötigt Windows x64 oder Windows 11 mit x64-Emulation.";
                }
            }, true));
            Section(info, "Open-Source-Lizenzen");
            LineOf(info, Read("Notices.txt"), 13);
            LineOf(info, Read("CallNotices.txt"), 13);
            return Task.CompletedTask;
        })));
        var r = Put(p, Row()); var field = Input(r, "", "", 1, 96); field.Width = 222;
        System.Windows.Automation.AutomationProperties.SetName(field, book.S("search"));
        var lang = Pick(r, "Sprache", Languages, Array.IndexOf(Languages, language));
        lang.SelectionChanged += (_, _) => HelpList(lang.SelectedItem.ToString());
        var results = Put(p, new StackPanel());
        void Fill()
        {
            results.Children.Clear();
            foreach (var group in book.Rows("articles").Where(a => Matches(a.Title() + " " + a.S("intro") + " " + a.S("keywords") + " " + string.Join(" ", a.Rows("steps")), field.Text)).GroupBy(a => a.S("category")))
            {
                Section(results, group.Key); var c = Card(results);
                foreach (var a in group)
                {
                    var b = Btn(a.Title() + (a["video"] is JObject ? "    ▶" : ""), () => Article(a.S("slug"), language));
                    b.HorizontalContentAlignment = HorizontalAlignment.Left; b.Background = Brush(White); b.Content = Txt((string)b.Content, 15, true, Blue); Put(c, b);
                }
            }
        }
        field.TextChanged += (_, _) => Fill(); Fill(); field.Focus(); return Task.CompletedTask;
    }, true);
    void Article(string slug, string language) => Go("Hilfe", p =>
    {
        var article = Data.Help.Value.Obj(language).Rows("articles").FirstOrDefault(x => x.S("slug") == slug) ?? throw new InvalidDataException("Artikel nicht gefunden.");
        Header(p, article.Title(), article.S("intro"));
        if (article["video"] is JObject video)
        {
            var slot = Card(p); Put(slot, Btn("▶  " + Data.Help.Value.Obj(language).S("tutorials"), () =>
            {
                slot.Children.Clear(); Player(p, slot, new Uri(Origin + "/tutorials/" + Id(video.S("id")) + (language == "de" ? "-de.mp4" : "-en.mp4")));
            }));
        }
        var box = Card(p); int i = 1; foreach (var step in article.Rows("steps")) LineOf(box, (i++) + ".   " + step.S(), 16);
        if (article.S("hint") != "") LineOf(box, article.S("hint"), 14, true, Blue);
        if (article.S("path") != "" && article.S("action") != "") Put(box, Btn(article.S("action"), () => Navigate(article.S("path")), true));
        return Task.CompletedTask;
    });
    void Activity()
    {
        if (!Member()) return;
        Go("Aktivitäten", p =>
        {
            Header(p, "Aktivitäten");
            Add(Put(p, Row()), Btn("Warenkorb (" + basket.Lines.Sum(x => x.Quantity) + ")", CartView), Btn("Meine Vereinshefte", () => Magazines(true)));
            var grid = Put(p, Row()); foreach (var a in Activities) { var b = Btn(a.Value + "   →", () => Records(a.Value, a.Key)); b.Background = Brush(White); b.Width = 222; b.Height = 64; Put(grid, b); }
            return Task.CompletedTask;
        }, true);
    }
    void Market(string part = "", string query = "", int number = 1) => Go("Sponsoring", async p =>
    {
        Header(p, "Sponsoring", "Finde Creator, Pakete und Kampagnen.");
        var tabs = Put(p, Row());
        Add(tabs, Btn("Media-Kits", () => Market(), part == ""), Btn("Pakete", () => Market("/packages"), part == "/packages"),
            Btn("Kampagnen", () => Market("/campaigns"), part == "/campaigns"),
            Btn("Meine Kooperationen", () => { if (Member()) Records("Kooperationen", "/me/partnerships?tab=brand&page=1"); }));
        var search = Put(p, Row()); var q = Input(search, "", query, 1, 80); q.Width = 238;
        var b = Btn("Suchen", () => Market(part, q.Text.Trim()), true); Put(search, b); Enter(q, b);
        var result = await Get(p, Param("/sponsoring" + part + "?page=" + number, "q", query));
        if (result.Rows().Count == 0) LineOf(p, "Aktuell keine passenden Angebote.", 15, false, Muted);
        foreach (var item in result.Rows())
        {
            var box = Card(p); LineOf(box, item.Title(), 19, true); var row = Put(box, Row());
            var handle = item.S("handle") != "" ? item.S("handle") : item.Obj("creator").S("handle");
            if (handle != "")
            {
                Add(row, Btn("Profil", () => Creator(handle)), Btn("Media-Kit", () => Records("Media-Kit", "/sponsoring/kit?handle=" + Id(handle))),
                    Do("PDF sichern", () => Document(p, "/sponsoring/kit.pdf?handle=" + Id(handle) + "&lang=de", "Media-Kit.pdf")));
            }
            Expand(box, item);
        }
        if (result.Flag("more")) Put(p, Btn("Weitere Ergebnisse", () => Market(part, query, number + 1)));
    }, true);
    void Course(string id) => Go("Kurs", async p =>
    {
        var path = "/library/courses/" + id; var course = await Get(p, path); Header(p, course.Title(), course.S("description"));
        LineOf(p, course.S("completed_count") + " von " + course.S("lesson_count") + " Lektionen abgeschlossen", 15, true, Blue);
        foreach (var module in course.Rows("modules"))
        {
            var c = Card(p); LineOf(c, module.Title(), 18, true);
            foreach (var lesson in module.Rows("lessons")) Put(c, Btn((lesson.Flag("completed") ? "✓  " : "") + lesson.Title(), () => Lesson(path + "/lessons/" + Id(lesson.S("id")))));
        }
        if (course.Flag("certificate_enabled"))
        {
            if (course["certificate"] is JObject) Put(p, Do("Zertifikat herunterladen", () => Document(p, path + "/certificate", "Zertifikat.pdf")));
            else if (course.N("completed_count") == course.N("lesson_count"))
            {
                var name = Input(p, "Name auf dem Zertifikat");
                Put(p, Do("Zertifikat ausstellen", () => Change(path + "/certificate", "POST", new { holder_name = name.Text })));
            }
        }
    });
    void Lesson(string path) => Go("Lektion", async p =>
    {
        var lesson = await Get(p, path); var c = Card(p); Header(c, lesson.Title());
        if (lesson["media"] is JObject media) Media(p, c, media);
        LineOf(c, lesson.Body(), 16);
        if (lesson["quiz"] is JObject quiz)
        {
            var groups = new List<List<CheckBox>>();
            foreach (var q in quiz.Rows("questions"))
            {
                Section(c, q.S("question")); var options = new List<CheckBox>(); groups.Add(options);
                foreach (var choice in q.Rows("answers"))
                {
                    var cb = Check(c, choice.S()); options.Add(cb);
                    cb.Checked += (_, _) => { if (!q.Flag("multiple")) foreach (var other in options.Where(x => x != cb)) other.IsChecked = false; };
                }
            }
            Put(c, Do("Antworten prüfen", async () =>
            {
                var result = await api.Send(path + "/quiz", "POST", new { answers = groups.Select(g => g.Select((x, i) => x.IsChecked == true ? i : -1).Where(v => v >= 0).ToArray()).ToArray() }, p.Token);
                MessageBox.Show(this, (result.Flag("passed") ? "Bestanden" : "Noch einmal versuchen") + " · " + result.S("score") + " %", "Ovateo");
            }, true));
        }
        else Put(c, Do(lesson.Flag("completed") ? "Als offen markieren" : "Abschliessen", () => Change(path + "/progress", "PUT", new { completed = !lesson.Flag("completed") }), true));
    });
}
