using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed partial class Shell
{
    readonly Cart basket = new Cart();

    static string OrderPhoto(string file)
    {
        using var stream = File.OpenRead(file);
        var image = new BitmapImage();
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = stream;
        image.DecodePixelWidth = 480;
        image.EndInit();
        if (image.PixelHeight > 480)
        {
            stream.Position = 0;
            image = new BitmapImage();
            image.BeginInit(); image.CacheOption = BitmapCacheOption.OnLoad;
            image.StreamSource = stream; image.DecodePixelHeight = 480; image.EndInit();
        }
        foreach (var quality in new[] { 85, 65, 45 })
        {
            var encoder = new JpegBitmapEncoder { QualityLevel = quality };
            encoder.Frames.Add(BitmapFrame.Create(image, null, null, null));
            using var output = new MemoryStream();
            encoder.Save(output);
            if (output.Length < 82000) return "data:image/jpeg;base64," + Convert.ToBase64String(output.ToArray());
        }
        throw new InvalidDataException("Bitte ein kleineres Foto wählen.");
    }
    void CartPick(Panel box, JObject seller, JToken product)
    {
        var goods = product.Obj("goods");
        var currency = Cart.CurrencyFor(seller, product);
        foreach (var k in new[] { "materials", "dimensions", "care" }) if (goods.S(k) != "") LineOf(box, goods.S(k));
        var variants = goods.Rows("variants");
        if (variants.Count == 0) { LineOf(box, "Keine Varianten verfügbar."); return; }
        if (goods.S("opens") != "") LineOf(box, "Erhältlich ab " + DateText(goods.S("opens")));
        var variant = Pick(box, "Ausführung", variants.Select(v => v.Title() + "  ·  " + v.S("left") + " verfügbar"));
        var controls = Put(box, new StackPanel());
        void Configure()
        {
            controls.Children.Clear();
            if (variant.SelectedIndex < 0) return;
            var choice = variants[variant.SelectedIndex];
            if (choice.N("left") == 0)
            {
                bool watching = false;
                Button? toggle = null;
                toggle = Do("Bei Verfügbarkeit benachrichtigen", async () =>
                {
                    if (!Member()) return;
                    await api.Send("/shop/watch", "POST", new { product_id = product.S("id"), variant = choice.S("id"), active = !watching }, page.Token);
                    watching = !watching; toggle!.Content = watching ? "Benachrichtigung deaktivieren" : "Bei Verfügbarkeit benachrichtigen";
                });
                Put(controls, toggle); return;
            }
            if (goods.S("opens") != "") return;
            var quantity = Pick(controls, "Menge", Enumerable.Range(1, Math.Min(99, choice.N("left"))).Select(n => "Anzahl   " + n));
            var answers = new JObject();
            var amount = Txt("", 17, true);
            Cart.Line Selected() => new Cart.Line(product, choice, answers, quantity.SelectedIndex + 1);
            void Price() => amount.Text = "Zwischensumme   " + Cart.Money((long)Selected().Unit() * (quantity.SelectedIndex + 1), currency);
            quantity.SelectionChanged += (_, _) => Price();
            foreach (var field in goods.Rows("options"))
            {
                var key = field.S("id");
                var name = field.Title() + (field.Flag("required") ? " *" : "") + (field.N("extra") > 0 ? "  +" + Cart.Money(field.N("extra"), currency) : "");
                void Set(string value) { answers[key] = value; Price(); }
                switch (field.S("kind"))
                {
                    case "choice":
                        LineOf(controls, name);
                        var select = Pick(controls, name, new[] { "Auswählen" }.Concat(field.Rows("choices").Select(x => x.S())));
                        select.SelectionChanged += (_, _) => Set(select.SelectedIndex <= 0 ? "" : (string)select.SelectedItem);
                        break;
                    case "check":
                        var check = Check(controls, name);
                        check.Click += (_, _) => Set(check.IsChecked == true ? "yes" : "");
                        break;
                    case "image":
                        LineOf(controls, name); var row = Put(controls, Row()); var filename = Txt("");
                        Add(row, Btn("Foto wählen", () =>
                        {
                            var picker = new OpenFileDialog { Filter = "Bilder|*.jpg;*.jpeg;*.png;*.bmp" };
                            if (picker.ShowDialog(this) == true) { Set(OrderPhoto(picker.FileName)); filename.Text = picker.SafeFileName; }
                        }), Btn("Entfernen", () => { Set(""); filename.Text = ""; }), filename);
                        break;
                    default:
                        var input = Input(controls, name, limit: 500);
                        input.TextChanged += (_, _) => Set(input.Text.Trim());
                        break;
                }
            }
            Price(); Put(controls, amount);
            var buttons = Put(controls, Row());
            Put(buttons, Btn("In den Warenkorb", () =>
            {
                if (!Member()) return;
                basket.Add(seller, Selected()); CartView();
            }, true));
            if (goods.S("box_tier") != "" && goods.S("box_tier") == seller.S("membership_tier_id"))
                Put(buttons, Btn("Als Mitgliederbox einrichten", () =>
                {
                    if (!Member()) return;
                    var boxCart = new Cart(); boxCart.Add(seller, new Cart.Line(product, choice, new JObject(), 1)); OrderPage(boxCart, true);
                }));
        }
        Configure(); variant.SelectionChanged += (_, _) => Configure();
    }
    static Func<JObject> Destination(Panel panel, out TextBox country)
    {
        var name = Input(panel, "Name", limit: 80);
        var street = Input(panel, "Strasse und Hausnummer", limit: 160);
        var zip = Input(panel, "PLZ", limit: 16);
        var city = Input(panel, "Ort", limit: 80);
        var code = country = Input(panel, "Ländercode (CH, DE, AT …)", "CH", limit: 2);
        return () => Cart.Address(name.Text, street.Text, zip.Text, city.Text, code.Text);
    }
    void CartView() { if (Member()) OrderPage(basket, false); }
    void OrderPage(Cart cart, bool box) => Go(box ? "Mitgliederbox" : "Warenkorb", p =>
    {
        if (cart.Lines.Count == 0) { Header(p, "Dein Warenkorb ist leer."); Put(p, Btn("Entdecken", () => Discover())); return Task.CompletedTask; }
        Header(p, cart.Seller.Title(), box ? "Wiederkehrende Lieferung für deine Mitgliedschaft" : "Warenkorb");
        var lines = Put(p, new StackPanel());
        void Refresh()
        {
            lines.Children.Clear();
            foreach (var line in cart.Lines)
            {
                var entry = Card(lines);
                LineOf(entry, line.Quantity + " × " + line.Product.Title() + "  ·  " + line.Variant.Title(), 17, true);
                if (box) continue;
                foreach (var field in line.Product.Obj("goods").Rows("options"))
                {
                    var answer = line.Answers.S(field.S("id"));
                    if (answer != "") LineOf(entry, field.Title() + "   " + (field.S("kind") switch { "image" => "Foto ausgewählt", "check" => "Ja", _ => answer }));
                }
                LineOf(entry, Cart.Money((long)line.Unit() * line.Quantity, cart.Currency));
                Put(entry, Btn("Entfernen", () => { cart.Remove(line); if (cart.Lines.Count == 0) Reload(); else Refresh(); }));
            }
        }
        Refresh();
        if (!box) Put(p, Btn("Weitere Artikel ansehen", () => Creator(cart.Seller.S("handle"), "Angebote")));
        var address = Card(p); Section(address, "Lieferadresse");
        var destination = Destination(address, out var country);
        var delivery = Put(address, new StackPanel());
        var rates = Array.Empty<JToken>(); ComboBox? shipping = null;
        void LoadRates()
        {
            delivery.Children.Clear(); shipping = null;
            rates = cart.Rates(country.Text);
            if (rates.Length == 0) { LineOf(delivery, "Für dieses Land ist kein Versand verfügbar."); return; }
            LineOf(delivery, "Versandart", 13, true);
            shipping = Pick(delivery, "Versandart", rates.Select(x => x.Title() + "  ·  " + (x.Flag("pickup") ? cart.Goods.S("pickup_info") : x.S("days"))));
        }
        country.TextChanged += (_, _) => LoadRates(); LoadRates();
        string Rate() => shipping != null && shipping.SelectedIndex >= 0 ? Id(rates[shipping.SelectedIndex].S("id")) : throw new InvalidDataException("Wähle eine Versandart.");
        if (box)
        {
            var line = cart.Lines.Single();
            Put(p, Do("Lieferung aktivieren", async () =>
            {
                var body = new { product_id = line.Product.S("id"), variant = line.Variant.S("id"), tier_id = cart.Goods.S("box_tier"), rate = Rate(), destination = destination(), confirm = true };
                if (!Confirm("Wiederkehrende Lieferung für diese Mitgliedschaft einrichten?")) return;
                await api.Send("/me/boxes", "PUT", body, p.Token);
                Records("Mitgliederboxen", "/me/boxes");
            }, true));
            return Task.CompletedTask;
        }
        var invoice = Card(p);
        var different = Check(invoice, "Andere Rechnungsadresse");
        var fields = Put(invoice, new StackPanel { Visibility = Visibility.Collapsed });
        var billing = Destination(fields, out _);
        different.Click += (_, _) => fields.Visibility = different.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        var note = Input(invoice, "Hinweis zur Bestellung (optional)", "", 2, 500);
        var promo = Input(invoice, "Rabattcode (optional)");
        LineOf(invoice, "Bei der Preisprüfung werden die Adressen und gewählten Optionen einschliesslich Fotos an Ovateo übermittelt.", 13, false, Muted);
        Put(invoice, Do("Gesamtpreis prüfen", async () =>
        {
            var item = cart.Payload(destination(), different.IsChecked == true ? billing() : null, Rate(), note.Text);
            var body = new JObject { ["creator_id"] = Id(cart.Seller.S("id")), ["item"] = item, ["currency"] = cart.Currency, ["age_confirmed"] = false, ["withdrawal_waiver"] = false };
            if (promo.Text.Trim() != "") body["promo_code"] = promo.Text.Trim();
            var quote = await api.Send("/checkout/quote", "POST", body, p.Token);
            Cart.ApplyQuote(item, quote);
            ReviewOrder(body, quote, quote.Obj("total"));
        }, true));
        return Task.CompletedTask;
    });
}
