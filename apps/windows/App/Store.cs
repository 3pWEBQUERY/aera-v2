using System;
using System.IO;
using System.Globalization;
using System.Linq;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

internal sealed partial class Shell
{
    void Offers(Page p, JObject data)
    {
        var creator = data.Obj("creator"); var id = creator.S("id"); int count = 0;
        if (basket.Lines.Count > 0) Put(p, Btn("Warenkorb anzeigen (" + basket.Lines.Sum(l => l.Quantity) + ")", CartView));
        foreach (var (collection, kind, label) in new[]{("tiers","tier","Mitgliedschaften"),("products","product","Shop"),("courses","course","Kurse"),
            ("bundles","bundle","Pakete"),("passes","pass","Zeitpässe"),("request_offers","request","Anfragen"),("call_offers","booking","Einzeltermine"),
            ("group_offers","group_session","Gruppentermine")})
        {
            var entries = data.Rows(collection); if (entries.Count == 0) continue; Section(p, label);
            foreach (var item in entries)
            {
                count++; var panel = Card(p);
                if (item.Obj("image").S("url") != "") Photo(p, panel, item.Obj("image").S("url"), 198);
                LineOf(panel, item.Title(), 19, true); LineOf(panel, item.S("description"));
                if (item.S("starts_at") != "") LineOf(panel, DateText(item.S("starts_at")));
                if (item.S("minutes") != "") LineOf(panel, item.S("minutes") + " Minuten");
                foreach (var benefit in item.Rows("benefits")) LineOf(panel, "✓  " + benefit.S());
                if (item.S("trial_text") != "") LineOf(panel, item.S("trial_text"));
                if (kind == "product" && item["goods"] is JObject) { CartPick(panel, creator, item); continue; }
                if (item.Flag("owned")) Put(panel, Btn("Öffnen", () =>
                {
                    if (kind == "course") Course(Id(item.S("id"))); else if (kind == "product") Records(item.Title(), "/products/" + Id(item.S("id")) + "/delivery"); else Library();
                }));
                else if (item.Flag("sold_out")) LineOf(panel, "Ausverkauft");
                else if (kind == "tier" && creator.S("membership_tier_id") != "") Put(panel, Btn("Mitgliedschaft verwalten", () => Records("Mitgliedschaften", "/subscriptions")));
                else Offer(panel, id, kind, item, item.Rows("prices"));
                if (kind == "tier" && item.Flag("giftable") && item.S("member_limit") == "")
                    foreach (var currency in item.Rows("prices").Where(x => x.S("billing_interval") == "month").Select(x => x.S("currency")).Distinct())
                        Put(panel, Btn("Mitgliedschaft verschenken · " + currency, () => Gift(id, item, currency, true)));
            }
        }
        if (data["wishlist"] is JObject list && list.Flag("enabled")) { count++; Wishes(p, id, list); }
        if (data.Flag("tips_enabled"))
        {
            count++; Put(p, Btn("Trinkgeld geben", () => Purchase(id, "tip", new JObject { ["title"] = "Trinkgeld" }, new JObject { ["currency"] = creator.S("default_currency") })));
        }
        if (count == 0) LineOf(p, "Zurzeit gibt es keine Angebote.");
    }
    void Gift(string creator, JToken item, string currency, bool membership)
    {
        if (!Member()) return;
        Go("Geschenk", p =>
        {
            var box = Card(p); Header(box, item.Title() + " verschenken", currency + "  ·  Einmalige Zahlung");
            var durations = new[] { 1, 3, 6, 12 };
            var months = membership ? Pick(box, "Laufzeit", durations.Select(x => x == 1 ? "1 Monat" : x + " Monate")) : null;
            var name = Input(box, "Dein Name (optional)", limit: 80);
            var email = Input(box, "E-Mail für den Versand (optional)", limit: 254);
            var message = Input(box, "Grussbotschaft (optional)", "", 3, 300);
            LineOf(box, "Ohne E-Mail-Adresse kannst du den Geschenkcode nach der Zahlung selbst weitergeben.", 13, false, Muted);
            Put(box, Do("Geschenkpreis prüfen", async () =>
            {
                var entry = new JObject { ["kind"] = "gift", ["id"] = Id(item.S("id")) };
                if (months != null) entry["months"] = durations[months.SelectedIndex];
                if (name.Text.Trim() != "") entry["sender_name"] = name.Text.Trim();
                if (email.Text.Trim() != "") entry["recipient_email"] = email.Text.Trim();
                if (message.Text.Trim() != "") entry["message"] = message.Text.Trim();
                await SingleOrder(p, creator, entry, currency);
            }, true));
            return System.Threading.Tasks.Task.CompletedTask;
        });
    }
    async System.Threading.Tasks.Task SingleOrder(Page p, string creator, JObject item, string currency)
    {
        var body = new JObject { ["creator_id"] = Id(creator), ["item"] = item, ["currency"] = currency, ["age_confirmed"] = false, ["withdrawal_waiver"] = false };
        var quote = await api.Send("/checkout/quote", "POST", body, p.Token);
        ReviewOrder(body, quote, quote.Obj("total"));
    }
    void Wishes(Page p, string creator, JObject list)
    {
        Section(p, "Wunschliste");
        foreach (var wish in list.Rows())
        {
            var c = Card(p);
            LineOf(c, wish.Title(), 17, true); LineOf(c, wish.S("description"));
            int left = Math.Max(0, wish.N("target_minor") - wish.N("raised_minor") - wish.N("reserved_minor"));
            var currency = wish.S("currency");
            Put(c, new ProgressBar { Minimum = 0, Maximum = Math.Max(1, wish.N("target_minor")), Value = wish.N("raised_minor"), Height = 6, Margin = new Thickness(0, 0, 0, 9) });
            LineOf(c, "Noch offen   " + Cart.Money(left, currency));
            if (left < 1000 || list.S("mode") != "test") continue;
            var form = new StackPanel(); Put(c, new Expander { Header = "Wunsch unterstützen · Testmodus", Content = form });
            var amount = wish.Flag("collective") ? Input(form, "Beitrag in " + currency) : null;
            var anonymous = Check(form, "Anonym unterstützen", true);
            var message = Input(form, "Nachricht (optional)", "", 2, 300);
            LineOf(form, "Zum Beitrag kommen 8 % Gebühr. Der Gesamtbetrag wird vor der Bestellung angezeigt.");
            Put(form, Do("Preis prüfen", async () =>
            {
                if (!Member()) return;
                int minor = amount == null ? left : Minor(amount.Text);
                if (minor is < 1000 or > 90000 || (minor != left && left - minor < 1000)) throw new InvalidDataException("Beitrag von 10 bis 900 wählen. Der Rest muss 0 oder mindestens 10 betragen.");
                await SingleOrder(p, creator, new JObject { ["kind"] = "wish", ["id"] = Id(wish.S("id")), ["amount_minor"] = minor, ["anonymous"] = anonymous.IsChecked == true, ["message"] = message.Text.Trim() }, currency);
            }));
        }
        if (!list.Flag("suggestions")) return;
        var box = Card(p); Section(box, "Wunsch vorschlagen");
        var title = Input(box, "Titel"); var url = Input(box, "Produktlink");
        Put(box, Do("Vorschlag senden", async () =>
        {
            if (Member() && Confirm("Diesen Wunsch vorschlagen?")) await Change("/wishlist/suggest", "POST", new { creator_id = creator, title = title.Text.Trim(), url = Secure(url.Text.Trim()).AbsoluteUri });
        }));
    }
    static string Period(JToken price) => price.S("billing_interval") switch { "month" or "monthly" => " pro Monat", "year" or "yearly" => " pro Jahr", _ => "" };
    void Offer(Panel box, string creatorId, string kind, JToken item, JArray prices)
    {
        var row = Put(box, Row());
        foreach (var price in prices) Put(row, Btn((price.Money() == "" ? "Preis ansehen" : price.Money()) + Period(price) + "  →", () => Purchase(creatorId, kind, item, price), true));
    }
    static int Minor(string value)
    {
        if (!decimal.TryParse(value.Trim().Replace(',', '.'), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var n)
            || n <= 0 || n >= 1000000 || n * 100 != decimal.Truncate(n * 100)) throw new InvalidDataException("Gib einen positiven Betrag mit maximal zwei Nachkommastellen ein.");
        return (int)(n * 100);
    }
    void Purchase(string creatorId, string kind, JToken item, JToken price)
    {
        if (!Member()) return;
        Go("Angebot", async p =>
        {
            var box = Card(p); Header(box, item.Title(), price.Money() + Period(price));
            var entry = new JObject { ["kind"] = kind };
            if (kind != "tip") entry["id"] = Id(item.S("id"));
            if (kind == "tier") entry["price_id"] = Id(price.S("id"));
            var flexible = kind == "tip" || price.S("model") == "pay_what_you_want";
            var amount = flexible ? Input(box, "Betrag in " + price.S("currency")) : null;
            var answers = new Dictionary<string, TextBox>();
            if (kind == "request") foreach (var f in item.Rows("fields")) answers[f.S("id")] = Input(box, f.S("label") + (f.Flag("required") ? " *" : ""), "", 2, 1000);
            ComboBox? slot = null; TextBox? topic = null; JArray slots = new JArray();
            if (kind == "booking")
            {
                slots = (await Get(p, "/booking-types/" + Id(item.S("id")) + "/slots")).Rows("slots");
                if (slots.Count == 0) { LineOf(box, "Keine freien Termine."); return; }
                slot = Pick(box, "Termin", slots.Select(s => DateText(s.S()))); topic = Input(box, "Thema", "", 2, 500);
            }
            var promo = Input(box, "Rabattcode (optional)");
            Put(box, Do("Gesamtpreis prüfen", async () =>
            {
                if (amount != null) entry["amount_minor"] = Minor(amount.Text);
                if (slot != null) { entry["start"] = slots[slot.SelectedIndex]!.S(); entry["topic"] = topic!.Text.Trim(); }
                if (kind == "request") entry["answers"] = JObject.FromObject(answers.ToDictionary(x => x.Key, x => x.Value.Text.Trim()));
                var body = new JObject { ["creator_id"] = Id(creatorId), ["item"] = entry, ["currency"] = price.S("currency"), ["age_confirmed"] = false, ["withdrawal_waiver"] = false };
                if (promo.Text.Trim() != "") body["promo_code"] = promo.Text.Trim();
                var quote = await api.Send("/checkout/quote", "POST", body, p.Token);
                ReviewOrder(body, quote, price);
            }, true));
        });
    }
    void AddPaymentMethod() => Go("Zahlungsart hinzufügen", p =>
    {
        var box = Card(p); Header(box, "Zahlungsart hinzufügen", "Bei Stripe hinterlegen und anschliessend hier die gespeicherten Zahlungsarten aktualisieren.");
        var options = new[] { ("Karte · CHF", "card", "CHF"), ("Karte · EUR", "card", "EUR"), ("Karte · USD", "card", "USD"), ("TWINT · CHF", "twint", "CHF"), ("SEPA-Lastschrift · EUR", "sepa_debit", "EUR") };
        var choice = Pick(box, "Zahlungsart", options.Select(x => x.Item1));
        var result = Put(box, new StackPanel());
        choice.SelectionChanged += (_, _) => result.Children.Clear();
        Put(box, Do("Einrichtungslink anfordern", async () =>
        {
            var (name, type, currency) = options[choice.SelectedIndex];
            choice.IsEnabled = false;
            try
            {
                var setup = await api.Send("/me/payment-methods", "POST", new { type, currency, desktop = CheckoutPlatform }, p.Token);
                var address = PaymentUri(setup.S("checkout_url"));
                result.Children.Clear();
                LineOf(result, name + " bei Stripe einrichten. Öffne den Link ausserhalb von Ovateo.");
                Add(result, Btn("Stripe-Link kopieren", () => Clipboard.SetText(address.AbsoluteUri), true), Btn("Zahlungsarten aktualisieren", Back));
            }
            finally { choice.IsEnabled = true; }
        }));
        return System.Threading.Tasks.Task.CompletedTask;
    });
    void ChangeTier(string path, JObject membership) => Go("Tarif wechseln", async p =>
    {
        var creator = membership.Obj("creator");
        var current = membership.Obj("price");
        Header(p, creator.Title(), membership.Obj("tier").Title() + "  ·  " + current.Money() + Period(current));
        void Preview(JObject tier, JObject price, bool revert)
        {
            var box = Card(p);
            var choice = new { tier_id = Id(tier.S("id")), price_id = Id(price.S("id")) };
            var label = tier.Title() + " · " + price.Money() + Period(price);
            LineOf(box, label, 17, true);
            var details = Put(box, new StackPanel());
            Put(box, Do(revert ? "Geplanten Wechsel prüfen und zurücknehmen" : "Wechsel prüfen", async () =>
            {
                details.Children.Clear();
                var quote = await api.Send(path + "/change-preview", "POST", choice, p.Token);
                var due = quote.Obj("due_now").Money();
                if (due == "" || quote.Obj("new_amount").Money() != price.Money() || quote.S("effective_at") == "")
                    throw new InvalidDataException("Bitte lade die Tarife neu.");
                LineOf(details, "Jetzt fällig   " + due + "     ·     Beginn   " + DateText(quote.S("effective_at")), 15, true);
                var nonce = Guid.NewGuid().ToString();
                Put(details, Do(revert ? "Aktuellen Tarif behalten" : "Kostenpflichtig wechseln", async () =>
                {
                    if (!Confirm("Den Tarif " + label + " verbindlich bestätigen? Jetzt fällig sind " + due + ".")) return;
                    var latest = await api.Send(path + "/change-preview", "POST", choice, p.Token);
                    if (!JToken.DeepEquals(latest["new_amount"], quote["new_amount"]) || !JToken.DeepEquals(latest["due_now"], quote["due_now"]) ||
                        !DateTimeOffset.TryParse(latest.S("effective_at"), out var now) || !DateTimeOffset.TryParse(quote.S("effective_at"), out var prior) || (now - prior).Duration() > TimeSpan.FromMinutes(2))
                        throw new InvalidDataException("Der Tarif hat sich geändert. Bitte prüfe die Konditionen erneut.");
                    await api.Send(path + "/change", "POST", choice, p.Token, nonce); Back();
                }, true));
            }));
        }
        if (membership["pending_price"] is JObject pending)
        {
            LineOf(p, "Geplant   " + membership.S("pending_tier_name") + "  ·  " + pending.Money() + Period(pending));
            Preview(membership.Obj("tier"), current, true);
        }
        var shop = await Get(p, "/creators/" + Id(creator.S("handle")));
        if (shop.Obj("creator").S("id") != creator.S("id")) throw new InvalidDataException("Profil nicht verfügbar.");
        var count = 0;
        foreach (var tier in shop.Rows("tiers").OfType<JObject>())
            foreach (var price in tier.Rows("prices").OfType<JObject>())
                if (price.S("currency") == current.S("currency") && price.S("id") != current.S("id") && price.S("id") != membership.Obj("pending_price").S("id"))
                { Preview(tier, price, false); count++; }
        if (count == 0) LineOf(p, "Zurzeit sind keine weiteren Tarife verfügbar.");
    });
    void ReviewOrder(JObject original, JObject quote, JToken price)
    {
        string? key = null, fingerprint = null;
        Go("Bestellung prüfen", p =>
        {
            var total = quote.Obj("total"); var box = Card(p);
            Header(box, quote.S("item_label"), quote.S("legal_name") + "  " + quote.S("legal_address"));
            if (!quote.Flag("desktop_checkout") || total.Money() == "") throw new InvalidDataException("Für dieses Angebot ist der Desktop-Kauf nicht verfügbar.");
            if (original.Obj("item").S("kind") == "tier") LineOf(box, "Wiederkehrende Mitgliedschaft · " + price.Money() + Period(price), 16, true);
            if (original.Obj("item").S("recipient_email") != "") LineOf(box, "Geschenk an " + original.Obj("item").S("recipient_email"), 16, true);
            if (quote.N("access_hours") > 0) LineOf(box, "Zugang für " + quote.N("access_hours") + " Stunden", 16, true);
            if (original.Obj("item").S("kind") == "cart")
            {
                var delivery = quote.Obj("delivery");
                foreach (var row in delivery.Rows("lines"))
                    LineOf(box, row.S("qty") + " × " + row.Title() + "  " + row.S("label") + "     " + Cart.Money(row.N("amount"), total.S("currency")));
                LineOf(box, "Versand  ·  " + delivery.S("method") + "     " + Cart.Money(delivery.N("postage"), total.S("currency")));
                foreach (var field in new[] { "address", "billing" })
                {
                    if (original.Obj("item")[field] is not JObject destination) continue;
                    LineOf(box, field == "address" ? "Lieferadresse" : "Rechnungsadresse", 14, true);
                    LineOf(box, string.Join(", ", new[] { "name", "street", "zip", "city", "country" }.Select(k => destination.S(k))));
                }
            }
            foreach (var k in new[] { "discount", "credit", "tax" }) if (quote.Obj(k).Money() != "") LineOf(box, Label(k) + "   " + quote.Obj(k).Money());
            if (quote["trial"] is JObject trial) LineOf(box, "Probe bis " + DateText(trial.S("ends_at")) + ", danach " + trial.Obj("then").Money() + Period(price));
            LineOf(box, "Jetzt fällig   " + total.Money(), 22, true);
            var saved = original.Obj("item").S("kind") == "tier" ? quote.Rows("saved_methods") : new JArray();
            var method = Pick(box, "Zahlungsart", new[] { "Über Stripe bezahlen" }.Concat(saved.Select(x => x.S("brand") + " •••• " + x.S("last4"))));
            var age = quote.Obj("buyer").Flag("age_confirmed") ? null : Check(box, "Ich bin mindestens 16 Jahre alt.");
            var consent = Check(box, original.Obj("item").S("kind") switch
            {
                "tip" or "wish" => "Ich bestätige diese Zahlung.",
                "gift" => "Ich bestätige den Kauf dieses Geschenks.",
                "cart" => "Ich bestätige meine Bestellung und die Lieferadresse.",
                "booking" or "group_session" => "Ich buche diesen Termin verbindlich.",
                "request" => "Die Arbeit soll sofort beginnen. Ich weiss, dass mein Widerrufsrecht bei Lieferung erlischt.",
                _ => "Ich wünsche sofortigen Zugang und weiss, dass ich dadurch mein Widerrufsrecht verliere."
            });
            var agreed = Check(box, "Ich akzeptiere die Geschäftsbedingungen und habe die Datenschutzhinweise gelesen.");
            LineOf(box, "Für neue Zahlungsarten erhältst du einen Link zu Stripe. Die Bestätigung der Zahlung erfolgt dort.", 13, false, Muted);
            Put(box, Do("Verbindlich bestellen", async () =>
            {
                if (age?.IsChecked == false || consent.IsChecked != true || agreed.IsChecked != true) throw new InvalidDataException("Prüfe die Bestätigungen.");
                if (original.Obj("item").S("kind") == "cart" && !JToken.DeepEquals(original.Obj("item")["lines"], basket.Items()))
                    throw new InvalidDataException("Dein Warenkorb hat sich geändert. Bitte prüfe ihn erneut.");
                var body = (JObject)original.DeepClone(); body["age_confirmed"] = true; body["withdrawal_waiver"] = body.Obj("item").S("kind") is not ("tip" or "cart" or "gift" or "wish");
                if (method.SelectedIndex > 0) body["payment_method_id"] = saved[method.SelectedIndex - 1]!.S("id");
                if (quote.S("gift_code_id") != "") body["gift_code_id"] = quote.S("gift_code_id");
                var latest = await api.Send("/checkout/quote", "POST", body, p.Token);
                ValidateQuote(quote, latest);
                body["desktop"] = HostedCheckout(total);
                if (key != null && fingerprint != Api.Fingerprint(body.ToString())) throw new InvalidDataException("Prüfe zuerst die vorherige Bestellung unter Aktivitäten.");
                if (!Confirm(quote.S("item_label") + " für " + total.Money() + " verbindlich bestellen?")) return;
                if (key == null) { key = Guid.NewGuid().ToString(); fingerprint = Api.Fingerprint(body.ToString()); }
                var order = await api.Send("/checkout", "POST", body, p.Token, key);
                if (!JToken.DeepEquals(order["total"], total)) throw new InvalidDataException("Der Betrag hat sich geändert. Prüfe die Bestellung unter Aktivitäten.");
                Go("Zahlungsstatus", async screen =>
                {
                    Header(screen, quote.S("item_label"), total.Money());
                    var state = await Get(screen, "/checkout/" + Q(order.S("checkout_token")));
                    LineOf(screen, Label(state.S("status")), 20, true);
                    if (state.S("status") == "paid" && original.Obj("item").S("kind") == "cart" && JToken.DeepEquals(original.Obj("item")["lines"], basket.Items())) basket.Clear();
                    if (state.S("status") == "paid" && state.S("gift_code") != "")
                        Put(screen, Btn("Geschenkcode kopieren", () => Clipboard.SetText(state.S("gift_code")), true));
                    if (state.S("status") == "processing" && order.S("checkout_url") != "")
                    {
                        var url = PaymentUri(order.S("checkout_url"));
                        Put(screen, Btn("Stripe-Zahlungslink kopieren", () => Clipboard.SetText(url.AbsoluteUri)));
                    }
                    Add(screen, Btn("Status prüfen", Reload), Btn("Meine Käufe", Activity));
                }, replace: true);
            }, true));
            return System.Threading.Tasks.Task.CompletedTask;
        });
    }
}
