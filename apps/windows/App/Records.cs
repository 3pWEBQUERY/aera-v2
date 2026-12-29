using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal sealed partial class Shell
{
    static bool ShowField(string k) => k != "id" && !k.EndsWith("_id", StringComparison.Ordinal) && !k.EndsWith("_ids", StringComparison.Ordinal) &&
        !k.Contains("token") && !k.Contains("secret") && !k.Contains("password") && !k.Contains("url") && !k.Contains("seal") &&
        k is not ("enc" or "sign" or "kid" or "proof" or "key_material" or "license_keys" or "next_cursor" or "cursor");
    static string Display(JProperty property)
    {
        var text = property.Value.S();
        if (property.Value.Type == JTokenType.Boolean) return property.Value.Value<bool>() ? "Ja" : "Nein";
        if (property.Name.EndsWith("_at", StringComparison.Ordinal)) return DateText(text);
        return property.Name is "kind" or "status" or "type" or "state" ? Label(text) : text;
    }
    static void Describe(Panel box, JToken data)
    {
        if (data is not JObject record) { if (data.S() != "") LineOf(box, data.S()); return; }
        if (data.Money() != "") LineOf(box, data.Money(), 17, true, Blue);
        foreach (var field in record.Properties().Where(f => ShowField(f.Name) && f.Value.S() != ""))
        {
            if (data.Money() != "" && field.Name is "amount_minor" or "currency") continue;
            var row = Put(box, new DockPanel { LastChildFill = true, Margin = new Thickness(0, 2, 0, 5) });
            var name = Txt(Label(field.Name), 13, false, Muted); name.Width = 165; DockIt(row, name, Dock.Left); Put(row, Txt(Display(field)));
        }
        Expand(box, data);
    }
    static void Expand(Panel box, JToken data)
    {
        if (data is not JObject record) return;
        foreach (var field in record.Properties().Where(f => ShowField(f.Name) && f.Value.HasValues))
        {
            var fold = Put(box, new Expander { Header = Label(field.Name) + (field.Value is JArray rows ? "   ·   " + rows.Count : ""), Margin = new Thickness(0, 4, 0, 7) });
            fold.Expanded += (_, _) =>
            {
                if (fold.Content != null) return;
                var area = new StackPanel { Margin = new Thickness(12, 9, 0, 4) }; fold.Content = area;
                if (field.Value is JArray children) foreach (var item in children) Describe(item.HasValues ? Card(area) : area, item);
                else Describe(area, field.Value);
            };
        }
    }
    static string RowId(string root, JToken row) => root switch
    {
        "/members" => row.S("user_id"),
        "/admin/payments" => row.Obj("payment").S("id"),
        "/passes" => row.S("hours"),
        "/link-pages" => row.S("slug"),
        "/admin/feature-flags" or "/creators/me/features" => row.S("key"),
        "/comments" => row.Obj("comment").S("id"),
        _ => row.S("id")
    };
    static string ActionName(string method, string suffix) => suffix.Trim('/') switch
    {
        "" => method switch { "post" => "Neu erstellen", "delete" => "Löschen", _ => "Bearbeiten" },
        "publish" => "Veröffentlichen oder planen",
        "unpublish" => "Offline nehmen",
        "unschedule" => "Planung aufheben",
        "archive" => "Archivieren",
        "pin" => method == "delete" ? "Loslösen" : "Anheften",
        "restore" => "Wiederherstellen",
        "invite" => "Einladen",
        "refund" => "Erstatten",
        "test" => "Test senden",
        "cancel" => "Stornieren",
        "move" => "Verschieben",
        "decline" => "Ablehnen",
        "accept" => "Annehmen",
        "deliver" => "Liefern",
        "notes" => "Notiz hinzufügen",
        "access" => "Zugang gewähren",
        "modules" => "Modul anlegen",
        "lessons" => "Lektion anlegen",
        "order" => "Reihenfolge",
        "sign-out" => "Sitzungen beenden",
        "suspend" => "Sperren",
        "unsuspend" => "Entsperren",
        "decision" => "Entscheiden",
        "review" => "Prüfen",
        "rotate-token" => "Schlüssel erneuern",
        "settings" => "Einstellungen",
        "check" => "Prüfen",
        "deletion" => method == "delete" ? "Löschung widerrufen" : "Löschung beantragen",
        var suffixName => Label(suffixName.Replace('-', '_')) + (method == "delete" ? " entfernen" : "")
    };
    void Commands(Panel bar, string template, string endpoint, JToken value, bool row = false)
    {
        foreach (var property in Forms.Value.Properties())
        {
            var parts = property.Name.Split(' '); var method = parts[0]; var path = parts[1];
            if (path != template && !path.StartsWith(template + "/", StringComparison.Ordinal)) continue;
            var rest = path.Substring(template.Length);
            if (template is "/payments/:id" or "/admin/payments/:id" && rest=="/refund" && value.S("status") is not ("succeeded" or "paid" or "partially_refunded"))continue;
            if (rest.Contains(":") || rest.Count(c => c == '/') > 1) continue;
            if (template == "/creators/me" && rest != "" && rest != "/review-request") continue;
            if (template == "/posts/:id" && rest is "/vote" or "/reaction" or "/comments") continue;
            if (template == "/comments/:id" && rest == "/reaction") continue;
            if (template == "/group-sessions/:id" && rest == "/leave" || template == "/bookings/:id" && rest == "/ask-to-move") continue;
            if (template == "/requests/:id" && rest == "/cancel") continue;
            if (template == "/posts" && method=="post") {Put(bar,Btn("＋  Neuer Beitrag",Draft,true));continue;}
            if (template=="/admin/scans" || template=="/posts" && method=="patch")continue;
            if (template=="/wishlist" && rest is "/suggest" or "/organize")continue;
            if (template=="/courses/:id" && rest is "/order" or "/lessons")continue;
            if (template=="/admin/users/:id" && rest!="")continue;
            if (template=="/products/:id" && rest=="/license-keys" && value.S("kind")!="license_key")continue;
            if (template=="/posts/:id" && !PostAction(method,rest,value))continue;
            if (template=="/admin/scans/:id" && value.S("result")!="pending")continue;
            if (template=="/admin/moderation-actions/:id" && (value.Flag("lifted") || value.S("action")=="hold_payouts" && !IsAdmin))continue;
            if(template=="/team/members/:id" && rest=="/invite" && value.S("status")!="invited")continue;
            if(template=="/requests/:id" && (rest=="/accept" && value.S("status")!="open" || rest=="/deliver" && value.S("status")!="accepted" || rest=="/decline" && value.S("status") is not ("open" or "accepted")))continue;
            if(template=="/payout-account" && (value.S("country")=="" ? method!="post" || rest!="" : rest=="" && method=="post"))continue;
            // Die Vereinsheft-Formulare unterscheiden sich über das feste Feld "op" im Body.
            var target = template == "/fm/studio" ? endpoint : endpoint + rest;
            var name = StudioActionName(template,method,rest);

            if (template == "/team/members" && !row) name = "Teammitglied einladen";
            if (template == "/exports") name = "Export starten";
            var seed = method == "post" && !row && template != "/forums" ? new JObject() : value;
            if (rest == "/settings" && value["settings"] is JObject settings) seed = settings;
            if (template == "/shop/settings") seed = value.Obj("config");
            if (template == "/discord" && rest=="/roles") seed = new JObject { ["items"]=value.Obj("server").Rows("mappings") };
            if (template=="/forums" && method=="post") seed=new JObject{["kind"]=value.S("kind")};
            if (template == "/forums" && rest == "/order") seed = JObject.FromObject(new { forum_ids = value.Rows().Select(x => x.S("id")) });
            ActionForm(bar, property.Name, target, name, seed);
        }
    }
    void TopActions(Panel bar, string path, JObject data)
    {
        var root = path.Split('?')[0];
        if (StudioTop(bar,root,data))return;
        if (root == "/team") root = "/team/members";
        var source = data;
        if (root == "/forums") { source = (JObject)data.DeepClone(); source["kind"] = path.Contains("chat") ? "chat" : "forum"; }
        Commands(bar, root, root == "/pages/links" ? path : root, source);
    }
    void Records(string title, string path, bool studio = false, Action<Panel>? controls = null, Dictionary<string,string>? filters=null) => Go(title, async p =>
    {
        var root = path.Split('?')[0]; Header(p, title);
        var bar = Put(p, Row()); controls?.Invoke(bar);
        if(studio)StudioFilters(p, title, path, filters ?? new Dictionary<string,string>());
        var request=path;
        if(filters!=null)foreach(var entry in filters) request=Param(request,entry.Key,entry.Value);
        var data = await Get(p, request);
        if (path == "/me/fan-pass") { FanPass(p, data); return; }
        if (studio) TopActions(bar, path, data);
        if (path == "/me/payment-methods") Put(bar, Btn("Zahlungsart hinzufügen", AddPaymentMethod, true));
        if (path == "/exports?kind=personal_data") Put(bar, Do("Datenexport anfordern", () => Change("/exports", "POST", new { kind = "personal_data" })));
        if (path == "/me/deletion")
        {
            if (data["request"] is JObject pending)
            {
                if (!pending.Flag("by_staff")) Put(bar, Do("Löschung widerrufen", () => Change(path, "DELETE")));
            }
            else Put(bar, Do("Löschung beantragen", async () =>
            {
                if (Confirm("Die dauerhafte Löschung deines Kontos und deiner Daten beantragen?")) await Change(path);
            }));
        }
        if (root.EndsWith("/delivery", StringComparison.Ordinal))
        {
            foreach (var file in data.Rows("files")) Media(p, Card(p), file);
            foreach (var license in data.Rows("license_keys")) Put(p, Btn("Lizenzschlüssel kopieren", () => Clipboard.SetText(license.S())));
        }
        var field = root switch { "/retention/loyalty" => "rules", "/stream-messages" => "pending", _ => "items" };
        var summary = new JObject(data.Properties().Where(f => f.Name != field && ShowField(f.Name) && f.Value.Type != JTokenType.Null));
        if (summary.Count > 0) Describe(Card(p), summary);
        if (data[field] is not JArray) return;
        if (data.Rows(field).Count == 0) { LineOf(p, "Noch keine Einträge.", 15, false, Muted); return; }
        var search = Input(p, "Einträge filtern", "", 1, 128); var list = Put(p, new StackPanel());
        var rows = data.Rows(field).ToList();
        var selected=new HashSet<string>();
        if(studio && root is "/posts" or "/admin/scans") BulkBar(p,bar,root,selected);
        void Filter()
        {
            list.Children.Clear();
            foreach (var item in rows.Where(x => Matches(x.Title() + " " + x.FirstText("email", "description", "body", "status", "handle"), search.Text)))
            {
                if (item is not JObject row) { LineOf(list, item.S()); continue; }
                var box = Card(list); var name = row.Title();
                if (name == "" || name == row.S("id")) name = row.FirstText("device", "user_agent", "brand", "period_start", "created_at", "status");
                LineOf(box, name == "" ? title : name, 17, true);
                var meta = string.Join("   ·   ", new[] { row.Money(), row.Obj("price").Money(), Label(row.S("status")), DateText(row.FirstText("starts_at", "created_at", "last_seen_at")), row.S("description") }.Where(x => x != ""));
                if (meta != "") LineOf(box, meta, 13, false, Muted);
                if (studio && root=="/admin/scans" && row.S("preview_url")!="")Photo(p,box,row.S("preview_url"),160);
                if(studio && root is "/admin/reports" or "/admin/scans" or "/admin/users" or "/admin/creators" or "/admin/payments" or "/shop/orders")
                    LineOf(box, string.Join("   ·   ", new[]{row.S("email"),row.S("creator_name"),Label(row.S("category")),Label(row.S("result")),Label(row.S("review_status")),row.S("receipt_number"),row.Obj("media").S("file_name"),DateText(row.S("due_at"))}.Where(x=>x!="")),13,false,Muted);
                var links = Put(box, Row());
                if(studio && (root=="/posts" || root=="/admin/scans" && row.S("result")=="pending" && row.S("media_id")!=""))
                {
                    var key=row.S("id");var check=Check(links,"Auswählen",selected.Contains(key));
                    check.Checked+=(_,_)=>selected.Add(key);check.Unchecked+=(_,_)=>selected.Remove(key);
                }
                Put(links, Btn("Details", () => RecordDetail(title, root, row, studio)));
                var handle = row.Obj("creator").S("handle"); if (root == "/library/creators" && handle == "") handle = row.S("handle");
                if (handle != "") Put(links, Btn("Profil", () => Creator(handle)));
                if (root == "/me/sessions" && !row.Flag("current")) Put(links, Do("Abmelden", async () => { if (Confirm("Gerät abmelden?")) await Change(root + "/" + Id(row.S("id")), "DELETE"); }));
                if (root == "/exports" && row.S("status") == "ready") Put(links, Do("Herunterladen", async () =>
                {
                    var result = await Get(p, root + "/" + Id(row.S("id")) + "/download");
                    await Download(MediaUri(result), "Ovateo-" + row.S("kind") + (row.S("kind") == "personal_data" ? ".json" : ".zip"), p.Token);
                }));
                if (root == "/library/podcasts")
                {
                    var route = root + "/" + Id(row.Obj("creator").S("id"));
                    if (row.S("url") == "") Put(links, Do("Feed erstellen", () => Change(route, "PUT")));
                    else Add(links, Btn("Privaten Feed kopieren", () => Clipboard.SetText(Secure(row.S("url")).AbsoluteUri)), Do("Link erneuern", async () =>
                    {
                        if (Confirm("Der alte Link wird ungültig. Fortfahren?")) await Change(route + "/reset");
                    }));
                }
            }
        }
        search.TextChanged += (_, _) => Filter(); Filter();
        if (root is "/me/shipments" or "/shop/orders" && data.S("next") != "")
            Put(p, Btn("Weitere Lieferungen", () => Records(title, Param(root, "before", data.S("next")),studio)));
        var cursor = data.S("next_cursor"); if (cursor != "")
        {
            Button? more = null; more = Do("Weitere laden", async () =>
            {
                var next = await Get(p, Param(request, "cursor", cursor)); rows.AddRange(next.Rows(field)); Filter();
                if (next.S("next_cursor") == cursor || next.S("next_cursor") == "") p.Children.Remove(more); cursor = next.S("next_cursor");
            }); Put(p, more);
        }
    });
    void RecordDetail(string title, string root, JObject row, bool studio) => Go(title, async p =>
    {
        var key = RowId(root, row); var route = root == "/team" ? "/team/members" : root;
        var path = key == "" ? route : route + "/" + Id(key);
        var detail = row;
        if (key != "" && root is "/subscriptions" or "/orders" or "/courses" or "/products" or "/members" or "/requests" or "/bookings" or "/group-sessions"
            or "/broadcasts" or "/imports" or "/creators/me/highlights" or "/admin/creators" or "/admin/users" or "/admin/reports" or "/domains" or "/posts")
            detail = await Get(p, path + (root == "/posts" ? "/draft" : ""));
        var box = Card(p); Header(box, detail.Title() == "" ? title : detail.Title());
        var bar = Put(box, Row()); Describe(box, detail);
        if(studio)SpecialDetail(p,bar,root,path,row,detail);
        if (key == "") return;
        void ConfirmAction(string name, string suffix, string method = "POST", object? body = null) => Put(bar, Do(name, async () =>
        {
            if (Confirm(name + "?")) await Change(path + suffix, method, body);
        }));
        if (root is "/bookings" or "/group-sessions")
            Put(bar, Btn("Gesprächsraum", () => Call(path, root == "/group-sessions"), true));
        if (!studio)
        {
            switch (root)
            {
                case "/subscriptions":
                    if (detail.S("status") == "active" && !detail.Flag("cancel_at_period_end"))
                    {
                        Put(bar, Btn("Tarif wechseln", () => ChangeTier(path, detail)));
                        ConfirmAction("Einen Monat pausieren", "/pause", "POST", new { months = 1 });
                    }
                    if (detail.S("status") == "paused" || detail.Flag("cancel_at_period_end")) ConfirmAction("Fortsetzen", "/resume");
                    if (!detail.Flag("cancel_at_period_end") && detail.S("status") is "active" or "trialing" or "paused" or "past_due")
                        ConfirmAction("Zum Laufzeitende kündigen", "/cancel", "POST", new { });
                    break;
                case "/me/boxes":
                    Put(bar, Do("Lieferungen stoppen", async () =>
                    {
                        if (!Confirm("Künftige Lieferungen dieser Box stoppen?")) return;
                        await api.Send(path, "DELETE", ct: p.Token); Back();
                    }));
                    break;
                case "/me/shipments":
                    if (detail.S("status") is "sent" or "done")
                    {
                        var note = Input(box, "Grund der Rückgabe", "", 3, 500);
                        Put(box, Do("Rückgabe anfragen", async () =>
                        {
                            var reason = note.Text.Trim();
                            if (reason == "") throw new InvalidDataException("Bitte gib einen Grund an.");
                            if (!Confirm("Rückgabe für diese Lieferung beantragen?")) return;
                            await api.Send(path + "/return", "POST", new { note = reason }, p.Token); Back();
                        }));
                    }
                    break;
                case "/me/payment-methods":
                    if (!detail.Flag("is_default")) ConfirmAction("Als Standard verwenden", "", "PATCH", new { is_default = true });
                    ConfirmAction("Zahlungsart entfernen", "", "DELETE"); break;
                case "/requests": if (detail.S("status") == "pending" || detail.Flag("can_cancel")) ConfirmAction("Anfrage zurückziehen", "/cancel"); break;
                case "/bookings":
                    if (detail.Flag("can_cancel")) ConfirmAction("Termin absagen", "/cancel", "POST", new { note = "" });
                    ActionForm(bar, "post /bookings/:id/ask-to-move", path + "/ask-to-move", "Verschiebung anfragen", new JObject()); break;
                case "/group-sessions": if (detail["seat"] is JObject) ConfirmAction("Teilnahme absagen", "/leave"); break;
            }
            return;
        }
        var seed = root switch { "/comments" => row.Obj("comment"), "/admin/reports" => detail.Obj("report"), "/admin/users" => AdminSeed(detail), "/admin/payments" => detail.Obj("payment"), _ => detail };
        Commands(bar, route + "/:id", path, seed, true);
        if (root == "/posts")
        {
            Put(bar, Btn("Statistik", () => Records("Statistik", path + "/stats")));
            foreach (var file in detail.Rows("media")) {var media=file["media"] as JObject ?? file;Media(p,box,media);MediaTools(p,box,media);}
        }
        if (root == "/statements") Put(bar, Do("PDF speichern", () => Document(p, path + "/pdf", "Abrechnung.pdf")));
        if (root == "/imports") Put(bar, Btn("Importierte Mitglieder", () => Records("Import", path + "/members")));
        if (root == "/link-pages") Put(bar, Btn("Seite gestalten", () => DesignPage(title, "/pages/links?slug=" + Id(key),"/pages/links")));
        if (root == "/group-sessions") Put(bar, Btn("Teilnehmende", () => Records("Teilnehmende", path + "/seats")));
        void Children(string kind, JArray children)
        {
            foreach (var item in children.OfType<JObject>().Where(x => x.S("id") != ""))
            {
                var area = Card(p); LineOf(area, item.Title(), 16, true);
                var prefix = kind == "clips" ? "/creators/me/highlight-clips" : route + "/:id/" + kind;
                var endpoint = kind == "clips" ? "/creators/me/highlight-clips" : path + "/" + kind;
                Commands(Put(area, Row()), prefix + "/:id", endpoint + "/" + Id(item.S("id")), item, true);
            }
        }
        foreach (var kind in new[] { "partners", "notes", "access", "clips" }) Children(kind, detail.Rows(kind));

    });
}
