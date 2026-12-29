using System;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.IO;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    static readonly string[] Languages = { "de", "en", "fr", "it", "es", "pt", "nl" };
    async Task Verify(CancellationToken ct)
    {
        var me = await api.Send("/me", ct: ct);
        if (me.Flag("mfa_required")) { Mfa(); return; }
        if (me.S("id") == "") throw new InvalidDataException("Das Konto konnte nicht geladen werden.");
        user = me; authenticating = false; api.Language = Languages.Contains(me.S("locale")) ? me.S("locale") : "de";
        ApplyTheme(me.S("color_mode")); notices.Start();
        _ = CheckNotices();
    }
    void Reset()
    {
        basket.Clear(); user = null; authenticating = false; notices.Stop(); api.Forget(); api.Language = "de"; Vault.Save("Library", null);
        history.Clear(); status.Text = ""; page.Leave(); noticeCount = 0; unread = false; ApplyTheme("auto");
    }
    async Task Logout()
    {
        if (!Confirm("Auf diesem Gerät abmelden und die Offline-Leseliste entfernen?")) return;
        var online = true;
        try { await api.Send("/auth/sign-out", "POST"); } catch { online = false; }
        Reset(); Welcome();
        if (!online) MessageBox.Show(this, "Du bist lokal abgemeldet. Prüfe die Sitzung später unter Geräte.", "Ovateo");
    }
    static StackPanel Center(Page p)
    {
        var container = Put(p, new StackPanel { MaxWidth = 478, Margin = new Thickness(0, 26, 0, 0) });
        var content = Card(container); content.Margin = new Thickness(10);
        Put(content, new Image { Source = Asset("Ovateo.png"), Width = 46, Height = 46, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(0, 2, 0, 20) });
        return content;
    }
    static void Enter(TextBox field, Button button) => field.KeyDown += (_, e) =>
    {
        if (e.Key == Key.Return && button.IsEnabled) { e.Handled = true; button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent)); }
    };
    void SignIn(bool register = false, bool paste = false)
    {
        if (user != null) { Account(); return; }
        if (api.SignedIn) { if (authenticating) Mfa(); else Go("Anmelden", async p => { await Verify(p.Token); if (!authenticating) Home(); }, true); return; }
        Go(register ? "Registrieren" : "Anmelden", p =>
        {
            var box = Center(p); Header(box, register ? "Konto erstellen" : "Willkommen bei Ovateo",
                "Wir schicken dir einen einmaligen Anmeldelink. Öffne die E-Mail und kopiere die Adresse des Links hierher.");
            var ask = Put(box, new StackPanel { Visibility = paste ? Visibility.Collapsed : Visibility.Visible });
            var email = Input(ask, "E-Mail-Adresse", "", 1, 254);
            var info = LineOf(box, "", 13, true, Blue); info.Visibility = Visibility.Collapsed;
            var request = Do("Link anfordern", async () =>
            {
                var address = email.Text.Trim();
                if (!Regex.IsMatch(address, @"^[^@\s]+@[^@\s]+\.[^@\s]+$")) throw new InvalidDataException("Prüfe die E-Mail-Adresse.");
                await api.Send("/auth/email-link", "POST", new { email = address, redirect_path = "/uebersicht" }, p.Token);
                info.Visibility = Visibility.Visible; info.Text = "Prüfe dein Postfach. Der Link gilt 15 Minuten.";
            });
            Enter(email, request); Put(ask, request);
            LineOf(box, "Anmeldelink aus der E-Mail", 14, true);
            var link = Put(box, new PasswordBox { MaxLength = 2400 });
            System.Windows.Automation.AutomationProperties.SetName(link, "Vollständiger Anmeldelink");
            var submit = Do(register ? "Registrierung bestätigen" : "Anmelden", async () =>
            {
                var token = Token(link.Password); link.Clear();
                await CompleteLogin(p, "/auth/email-link/verify", new { token });
            }, true);
            link.KeyDown += (_, e) => { if (e.Key == Key.Return && submit.IsEnabled) submit.RaiseEvent(new RoutedEventArgs(Button.ClickEvent)); };
            Put(box, submit); Put(box, Btn("Ohne Konto entdecken", () => Discover()));
            if (paste) link.Focus(); else email.Focus(); return Task.CompletedTask;
        });
    }
    void Mfa()
    {
        basket.Clear(); authenticating = true; user = null; notices.Stop(); Vault.Save("Library", null);
        Go("Anmeldung bestätigen", p =>
        {
            var box = Center(p); Header(box, "Zweiter Faktor", "Gib den Code deiner Authenticator-App oder einen Wiederherstellungscode ein.");
            var code = Input(box, "Code", "", 1, 64);
            var send = Do("Bestätigen", async () =>
            {
                await api.Send("/auth/mfa/verify", "POST", new { code = code.Text.Trim() }, p.Token);
                await Verify(p.Token); if (!authenticating) Home();
            }, true);
            Put(box, send); Put(box, Do("Mit Passkey bestätigen", () => PasskeyLogin(p))); Put(box, Do("Abmelden", Logout)); Enter(code, send); code.Focus(); return Task.CompletedTask;
        }, true);
    }
    void SecuritySetup() => Go("Authenticator einrichten", p =>
    {
        var box = Card(p); Header(box, "Zweiter Faktor", "Nach der Bestätigung ersetzt die neue Einrichtung einen bisherigen Authenticator und die alten Wiederherstellungscodes.");
        Put(box, Do("Einrichtung starten", async () =>
        {
            var setup = await api.Send("/me/mfa", "POST", ct: p.Token);
            box.Children.Clear();
            LineOf(box, "Trage diesen Schlüssel in deine Authenticator-App ein.", 16, true);
            var secret = Regex.Match(setup.S("otpauth_url"), @"[?&]secret=([A-Z2-7]+)").Groups[1].Value;
            Input(box, "Geheimer Schlüssel", secret).IsReadOnly = true;
            Input(box, "Wiederherstellungscodes sicher aufbewahren", string.Join("\r\n", setup.Rows("recovery_codes").Values<string>()), 10).IsReadOnly = true;
            var code = Input(box, "Sechsstelliger Code", "", 1, 6);
            Put(box, Do("Aktivieren", async () =>
            {
                await api.Send("/me/mfa/confirm", "POST", new { code = code.Text }, p.Token);
                await Verify(p.Token); Account();
            }, true));
        })); return Task.CompletedTask;
    });
    void Account()
    {
        if (!Member()) return;
        Go("Mein Konto", p =>
        {
            var me = user!;
            Header(p, "Mein Konto", me.S("email"));
            var tools = Put(p, Row());
            Add(tools, Btn("Geräte", () => Records("Geräte", "/me/sessions")), Btn("Zweiter Faktor", SecuritySetup), Btn("Passkeys", Passkeys),
                Btn("Mitteilungseinstellungen", Preferences), Btn("Team wechseln", Teams), Btn("Zahlungsarten", () => Records("Zahlungsarten", "/me/payment-methods")),
                Btn("Meine Daten", () => Records("Datenexport", "/exports?kind=personal_data")), Do("Abmelden", Logout));
            var box = Card(p); Section(box, "Profil");
            var name = Input(box, "Anzeigename", me.S("display_name"), 1, 80);
            var zone = Input(box, "Zeitzone", me.S("time_zone"), 1, 64);
            var country = Input(box, "Land (z. B. CH)", me.S("country"), 1, 2);
            LineOf(box, "Kontosprache", 13, true);
            var lang = Pick(box, "Kontosprache", new[] { "Deutsch", "English", "Français", "Italiano", "Español", "Português", "Nederlands" }, Array.IndexOf(Languages, api.Language));
            var modes = new[] { "auto", "light", "dark" };
            LineOf(box, "Erscheinungsbild", 13, true); var mode = Pick(box, "Erscheinungsbild", new[] { "Wie Windows", "Hell", "Dunkel" }, Math.Max(0, Array.IndexOf(modes, me.S("color_mode"))));
            var actions = Put(box, Row());
            Add(actions, Do("Speichern", async () =>
            {
                var changes = new JObject { ["locale"] = Languages[lang.SelectedIndex], ["color_mode"] = modes[mode.SelectedIndex] };
                if (name.Text.Trim() != "") changes["display_name"] = name.Text.Trim();
                if (zone.Text.Trim() != "") changes["time_zone"] = zone.Text.Trim();
                if (country.Text.Trim() != "") changes["country"] = country.Text.Trim().ToUpperInvariant();
                await api.Send("/me", "PATCH", changes, p.Token); await Verify(p.Token); if (!authenticating) Reload();
            }, true), Do("Profilbild wählen", async () =>
            {
                var id = await Upload(p, "avatar");
                if (id == null) return;
                await api.Send("/me", "PATCH", new { avatar_media_id = id }, p.Token); await Verify(p.Token); if (!authenticating) Reload();
            }));
            Section(p, "Datenschutz und Zugang");
            Put(p, Btn("Löschung verwalten", () => Records("Kontolöschung", "/me/deletion")));
            return Task.CompletedTask;
        }, true);
    }
    void Teams() => Go("Team wechseln", async p =>
    {
        var teams = await Get(p, "/me/teams");
        async Task Switch(string? creator)
        {
            await api.Send("/me/workspace", "PUT", new { creator_id = creator }, p.Token);
            basket.Clear(); history.Clear(); await Verify(p.Token); if (!authenticating) { if (creator == null) Home(); else Studio(); }
        }
        Header(p, "Team wechseln");
        Put(p, Do("Persönliches Konto", () => Switch(null)));
        foreach (var team in teams.Rows())
        {
            var c = Card(p); LineOf(c, team.Obj("creator").Title(), 18, true);
            if (team.S("status") == "invited") Put(c, Do("Einladung annehmen", () => Change("/me/teams/" + Id(team.S("id")) + "/accept")));
            else if (team.Flag("available")) Put(c, Do("Wechseln", () => Switch(team.Obj("creator").S("id"))));
        }
    });
    void Preferences() => Go("Mitteilungseinstellungen", async p =>
    {
        Header(p, "Mitteilungseinstellungen", "Diese Einstellungen gelten für dein Konto auf allen verbundenen Geräten.");
        var result = await Get(p, "/me/notification-prefs");
        foreach (var c in result.Rows("creators"))
        {
            var box = Card(p); LineOf(box, c.Title(), 18, true);
            foreach (var pref in result.Rows("prefs").Where(x => x.S("creator_id") == c.S("id")))
            {
                var r = Put(box, Row()); var kind = pref.S("kind"); var label = LineOf(r, Label(kind), 14, true); label.Width = 178;
                var email = Check(r, "E-Mail", pref.Flag("email_enabled")); email.Visibility = kind == "post_comment" ? Visibility.Collapsed : Visibility.Visible;
                var push = Check(r, "Push", pref.Flag("push_enabled"));
                Put(r, Do("Speichern", () =>
                {
                    var item = new JObject { ["creator_id"] = c.S("id"), ["kind"] = kind, ["push_enabled"] = push.IsChecked == true };
                    if (kind != "post_comment" && (email.IsChecked == true) != pref.Flag("email_enabled")) item["email_enabled"] = email.IsChecked == true;
                    return Change("/me/notification-prefs", "PUT", new { prefs = new[] { item } });
                }));
            }
        }
    });
    async Task CheckNotices()
    {
        if (user == null) return;
        var current = user;
        try
        {
            var data = await api.Send("/community-notices?limit=1");
            var mail = await api.Send("/conversations?as=fan&filter=unread&limit=1&groups=1");
            if (user != current) return;
            var active = mail.Rows().Count > 0 || mail.Rows("groups").Count > 0;
            var count = data.N("unread");
            if (count == noticeCount && active == unread) return;
            noticeCount = count; unread = active; Navigation();
            Title = (count > 0 ? "(" + count + ") " : "") + heading.Text + "  ·  Ovateo";
        }
        catch (Problem e) when (user == current && e.Code is "expired" or "mfa_required") { Report(e); }
        catch (Exception) { /* Retry on the next timer tick. */ }
    }
    void Notices()
    {
        if (!Member()) return;
        Go("Mitteilungen", async p =>
        {
            Header(p, "Mitteilungen"); var row = Put(p, Row());
            Add(row, Do("Alle als gelesen markieren", () => Change("/community-notices/read", "POST", new { })), Btn("Einstellungen", Preferences));
            await Pages(p, "/community-notices", x =>
            {
                var c = Card(p); LineOf(c, x.Obj("creator").Title(), 16, true);
                LineOf(c, (x.Flag("read") ? "" : "●  ") + x.S("actor") + "   ·   " + (x.Obj("post").Title() != "" ? x.Obj("post").Title() : x.Obj("thread").Title()), 15, true);
                LineOf(c, x.FirstText("excerpt", "text", "message", "title", "body", "kind")); LineOf(c, DateText(x.S("created_at")), 13, false, Muted);
                var target = x.FirstText("path", "target_path", "url", "href");
                if (target.StartsWith("/", StringComparison.Ordinal) && x.Obj("creator").S("handle") != "") target = "/c/" + Id(x.Obj("creator").S("handle")) + target;
                if (target != "") Put(c, Do("Öffnen", async () =>
                {
                    var kind = x["post"] is JObject ? "post" : "thread";
                    if (!x.Flag("read") && x.Obj(kind).S("id") != "") await api.Send("/community-notices/read", "POST", new JObject { [kind + "_id"] = x.Obj(kind).S("id") }, p.Token);
                    Navigate(target);
                }));
            });
        }, true);
    }
}
