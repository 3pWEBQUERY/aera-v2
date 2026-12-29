using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    void Studio(bool admin = false, int days = 7)
    {
        if (!Member()) return;
        if (!admin && user.S("creator_id") == "" && user!["team"] is not JObject) { Setup(); return; }
        var title = admin ? "Administration" : "Creator-Studio";
        Go(title, async p =>
        {
            var member = user!; var tools = Areas.Where(a => a.Admin == admin && a.Visible(member)).ToArray();
            Header(p, title, member.Obj("team").Title());
            var buttons = Put(p, Row());
            if (!admin)
            {
                if (tools.Any(a => a.Path == "/posts")) Put(buttons, Btn("＋  Neuer Beitrag", Draft, true));
                if (!(member["team"] is JObject)) Add(buttons, Btn("Veröffentlichung", Publish), Btn("Einrichtung", Setup));
            }
            var figures = Put(p, new StackPanel());
            var filter = Input(p, "Werkzeug suchen", "", 1, 80); var results = Put(p, new StackPanel());
            void Filter()
            {
                results.Children.Clear();
                foreach (var group in tools.Where(a => Matches(a.Group + " " + a.Name, filter.Text)).GroupBy(a => a.Group))
                {
                    Section(results, group.Key); var row = Put(results, Row());
                    foreach (var a in group)
                    {
                        var button = Btn(a.Name, () => Desk(a)); button.Width = 223; button.Height = 55;
                        button.Background = Brush(White); button.Content = Txt(a.Name, 14, true); Put(row, button);
                    }
                }
                figures.Visibility = filter.Text == "" ? Visibility.Visible : Visibility.Collapsed;
            }
            filter.TextChanged += (_, _) => Filter(); Filter();
            if (admin) return;
            try
            {
                var home = await Get(p, "/studio/home"); var grid = Put(figures, Row());
                void Figure(string label, string value)
                {
                    var tile = Card(grid, 195); LineOf(tile, label, 13, false, Muted); LineOf(tile, value, 21, true);
                }
                Figure("Neue Mitglieder", home.S("new_members_month")); Figure("Neue Follower", home.S("new_followers_month"));
                foreach (var type in new[] { "revenue_today", "revenue_month" }) if (home.Rows(type).Count > 0)
                    Figure(type == "revenue_today" ? "Umsatz heute" : "Umsatz diesen Monat", string.Join("  ", home.Rows(type).Select(x => x.Money())));
                foreach (var task in home.Rows("tasks")) LineOf(figures, "○  " + task.Title());
                var series = await Get(p, "/studio/overview?days=" + days);
                var graph = Card(figures); var controls = Put(graph, Row());
                var metric = Pick(controls, "Kennzahl", series["post_views"] != null ? new[] { "Aktive Mitglieder", "Aufrufe" } : new[] { "Aktive Mitglieder" });
                foreach (var n in new[] { 7, 30, 90 }) Put(controls, Btn(n + " Tage", () => Studio(false, n), n == days));
                var bars = Put(graph, new UniformGrid { Rows = 1, Height = 105, Margin = new Thickness(0, 10, 0, 9) });
                void Chart()
                {
                    bars.Children.Clear(); var values = series.Rows(metric.SelectedIndex == 0 ? "members" : "post_views").Values<int>().ToArray();
                    var peak = Math.Max(1, values.DefaultIfEmpty().Max());
                    for (int i = 0; i < values.Length; i++)
                    {
                        var date = DateTime.Today.AddDays(i + 1 - values.Length).ToString("dd.MM.yyyy");
                        Put(bars, new Border
                        {
                            Height = 1 + 101.0 * values[i] / peak,
                            Background = Brush(Blue),
                            VerticalAlignment = VerticalAlignment.Bottom,
                            Margin = new Thickness(1, 0, 1, 0),
                            CornerRadius = new CornerRadius(3, 3, 0, 0),
                            ToolTip = date + "   ·   " + values[i]
                        });
                    }
                }
                metric.SelectionChanged += (_, _) => Chart(); Chart();
            }
            catch (Problem ex) when (ex.Code != "expired") { LineOf(figures, ex.Message, 13, false, Muted); }
        }, true);
    }
    void Setup() => Go("Einrichtung", async p =>
    {
        var state = await Get(p, "/onboarding"); var step = Math.Max(1, state.N("step")); var box = Card(p);
        if (state.Flag("completed")) { Header(box, "Deine Seite ist eingerichtet."); Put(box, Btn("Veröffentlichung prüfen", Publish)); return; }
        Header(box, "Creator werden", "Schritt " + step + " von 5");
        if (state.S("guardian_consent_status") == "required")
        {
            ActionForm(box, "post /creators/me/guardian-consent", "/creators/me/guardian-consent", "Einwilligung anfordern", state); return;
        }
        Func<object> content;
        if (step == 1)
        {
            var name = Input(box, "Anzeigename", state.S("name") == "" ? user.S("display_name") : state.S("name"), 1, 40);
            var handle = Input(box, "Adresse bei Ovateo", state.S("handle"), 1, 40); var date = Input(box, "Geburtsdatum · JJJJ-MM-TT", state.S("birth_date"), 1, 10);
            content = () => new { name = name.Text.Trim(), handle = handle.Text.Trim().ToLowerInvariant(), birth_date = date.Text.Trim() };
        }
        else if (step == 2)
        {
            Section(box, "Welche Themen passen zu dir?");
            var topics = Topics.Keys.Where(k => k != "").Concat(new[] { "other" }).ToDictionary(k => k, k => Check(box, k == "other" ? "Sonstiges" : Topic(k), state.Rows("creator_types").Values<string>().Contains(k)));
            content = () => new { creator_types = topics.Where(x => x.Value.IsChecked == true).Select(x => x.Key).ToArray() };
        }
        else if (step == 3)
        {
            Section(box, "Bereiche"); var fields = state.Rows("features").ToDictionary(f => f.S("key"), f => Check(box, Label(f.S("key")), f.Flag("enabled")));
            content = () => new { features = fields.Select(x => new { key = x.Key, enabled = x.Value.IsChecked == true }).ToArray() };
        }
        else if (step == 4)
        {
            var color = Input(box, "Akzentfarbe", state.S("accent_color") == "" ? "#3057ee" : state.S("accent_color"), 1, 7); content = () => new { accent_color = color.Text.ToLowerInvariant() };
        }
        else
        {
            var kind = Pick(box, "Erstes Angebot", new[] { "Später einrichten", "Trinkgeld", "Mitgliedschaft" }); var currency = state.Obj("suggested_price").S("currency");
            var name = Input(box, "Name der Mitgliedschaft"); var amount = Input(box, "Monatspreis in " + currency);
            content = () => kind.SelectedIndex == 2 ? new { kind = "tier", tier_name = name.Text.Trim(), monthly_price = new { amount_minor = Minor(amount.Text), currency } } : new { kind = kind.SelectedIndex == 1 ? "tips" : "skip" };
        }
        Put(box, Do(step == 5 ? "Einrichtung abschliessen" : "Speichern und weiter", async () =>
        {
            var changed = await api.Send("/onboarding/steps/" + step, "PUT", content(), p.Token);
            if (step == 1 || changed.Flag("completed")) await Verify(p.Token);
            if (authenticating) return;
            if (changed.Flag("completed")) Studio(); else Reload();
        }, true));
    });
    void Publish() => Go("Veröffentlichung", async p =>
    {
        var data = await Get(p, "/creators/me/publish-state"); var box = Card(p); var online = data.S("status") == "published";
        Header(box, online ? "Deine Seite ist öffentlich" : "Vor der Veröffentlichung");
        foreach (var item in data.Rows("checklist")) LineOf(box, (item.Flag("done") ? "✓   " : "○   ") + Label(item.S("key")) + (item.Flag("required") ? "" : "   ·   Optional"));
        var action = online ? "Seite offline nehmen" : "Seite veröffentlichen";
        var submit = Do(action, async () => { if (Confirm(action + "?")) await Change("/creators/me/" + (online ? "unpublish" : "publish")); }, true);
        submit.IsEnabled = online || data.Flag("can_publish"); Put(box, submit);
    });
    void Draft() => Workshop("Neuer Beitrag","post /posts","/posts",new JObject());
    void Desk(Area a, string state = "open", int days = 30)
    {
        if (user == null || !a.Visible(user)) return;
        var path = a.Path; var root = path.Split('?')[0];
        if (path == "/creators/me/plan") { Plans(); return; }
        if (path == "/creators/me/translation") { TranslatePage(); return; }
        if (path == "/studio/postfach") { Inbox(true); return; }
        if (path == "/creators/me/download-marks")
        {
            Go(a.Name, p => { var code = Input(p, "Wasserzeichen", "", 1, 40); Put(p, Btn("Prüfen", () => Records(a.Name, path + "/" + Id(code.Text.Trim())))); return Task.CompletedTask; }); return;
        }
        if (path is "/studio/beitragsansicht" or "/studio/suche" or "/creators/me/theme" or "/pages/home" or "/pages/links")
        {
            DesignPage(a.Name, path switch { "/studio/suche"=>"/pages/home", "/studio/beitragsansicht"=>"/creators/me/theme", _=>path },path);return;
        }
        if (path is "/seite/ansicht" or "/studio/knoepfe" or "/studio/forum/meldungen")
        {
            Go(a.Name, async p =>
            {
                var me = await Get(p, "/creators/me"); var handle = Id(me.S("handle"));
                if (path == "/seite/ansicht") { Creator(handle, preview: "?preview_as=visitor"); return; }
                if (path == "/studio/forum/meldungen") { Moderator("/creators/" + handle + "/moderation"); return; }
                Header(p, a.Name); var profile = Origin + "/c/" + handle;
                var label = Input(p, "Beschriftung", "Jetzt unterstützen"); var target = Input(p, "Ziel bei Ovateo", profile);
                Put(p, Btn("HTML für Kaufbutton kopieren", () =>
                {
                    var url = Secure(target.Text.Trim()); if (url.Host != "ovateo.com") throw new InvalidDataException("Verwende eine Ovateo-Adresse.");
                    Clipboard.SetText("<a href=\"" + System.Net.WebUtility.HtmlEncode(url.AbsoluteUri) + "\">" + System.Net.WebUtility.HtmlEncode(label.Text) + "</a>");
                }));
            }); return;
        }
        var dated = root is "/analytics" or "/analytics/forums" or "/link-page/stats" or "/admin/metrics";
        var timed = root is "/requests" or "/bookings" or "/group-sessions";
        if (dated) path += "?from=" + DateTime.Today.AddDays(1 - days).ToString("yyyy-MM-dd") + "&to=" + DateTime.Today.ToString("yyyy-MM-dd");
        if (timed) path += "&state=" + state;
        Records(a.Name, path, true, bar =>
        {
            if (dated) foreach (var n in new[] { 7, 30, 90 }) Put(bar, Btn(n + " Tage", () => Desk(a, state, n), days == n));
            if (timed) Add(bar, Btn("Offen", () => Desk(a, "open"), state == "open"), Btn("Erledigt", () => Desk(a, "done"), state == "done"));

        });
    }
}
