using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed class Cart
{
    internal sealed class Line
    {
        internal readonly JToken Product, Variant;
        internal readonly JObject Answers;
        internal readonly int Quantity;
        internal Line(JToken product, JToken variant, JObject answers, int quantity)
        {
            Product = product; Variant = variant; Answers = (JObject)answers.DeepClone(); Quantity = quantity;
        }
        internal JObject Payload() => new JObject
        {
            ["product"] = Id(Product.S("id")),
            ["variant"] = Id(Variant.S("id")),
            ["answers"] = Answers.DeepClone(),
            ["qty"] = Quantity
        };
        internal int Unit()
        {
            var goods = Product.Obj("goods");
            var price = Variant.S("price") == "" ? Product.Rows("prices").FirstOrDefault().N("amount_minor") : Variant.N("price");
            if (goods.S("sale") != "") price = Math.Min(price, goods.N("sale"));
            int extras = goods.Rows("options").Where(o => Answers.S(o.S("id")) != "").Sum(o => o.N("extra"));
            int discount = goods.Flag("member") ? goods.N("discount") : 0;
            return Math.Max(100, checked((int)(((price + (long)extras) * (100 - discount) + 50) / 100)));
        }
    }
    readonly List<Line> lines = new List<Line>();
    internal IReadOnlyList<Line> Lines => lines;
    internal JObject Seller { get; private set; } = new JObject();
    internal JObject Goods => lines.FirstOrDefault()?.Product.Obj("goods") ?? new JObject();
    internal string Currency => CurrencyFor(Seller, lines.FirstOrDefault()?.Product);
    internal static string CurrencyFor(JObject creator, JToken? product)
    {
        var currency = creator.S("default_currency");
        if (currency == "") currency = product.Rows("prices").FirstOrDefault().S("currency");
        return currency == "" ? "CHF" : currency;
    }
    internal static string Money(long minor, string currency) => currency + " " + (minor / 100m).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
    internal void Clear() { lines.Clear(); Seller = new JObject(); }
    internal void Remove(Line line) { lines.Remove(line); if (lines.Count == 0) Clear(); }
    internal void Add(JObject seller, Line line)
    {
        if (lines.Count > 0 && Seller.S("id") != seller.S("id"))
            throw new InvalidDataException("Schliesse zuerst den Einkauf bei " + Seller.Title() + " ab oder leere den Warenkorb.");
        var goods = line.Product.Obj("goods");
        var previous = lines.Where(x => x.Product.S("id") == line.Product.S("id") && x.Variant.S("id") == line.Variant.S("id")).Sum(x => x.Quantity);
        if (goods.S("opens") != "" || lines.Count >= 30 || line.Quantity is < 1 or > 99 || previous + line.Quantity > line.Variant.N("left"))
            throw new InvalidDataException("Die gewünschte Menge ist nicht verfügbar.");
        foreach (var option in goods.Rows("options"))
            if (option.Flag("required") && string.IsNullOrWhiteSpace(line.Answers.S(option.S("id"))))
                throw new InvalidDataException("Bitte ausfüllen – " + option.Title());
        Seller = seller; lines.Add(line);
    }
    internal JToken[] Rates(string country) => Goods.Rows("rates").Where(x => x.Rows("countries").Any(c => c.S() == country.Trim().ToUpperInvariant())).ToArray();
    internal static JObject Address(string name, string street, string zip, string city, string country)
    {
        country = country.Trim().ToUpperInvariant();
        if (name.Trim() == "" || street.Trim().Length < 2 || zip.Trim().Length < 2 || city.Trim() == "" || !Regex.IsMatch(country, "^[A-Z]{2}$"))
            throw new InvalidDataException("Bitte vervollständige die Adresse und gib einen zweistelligen Ländercode ein.");
        return new JObject { ["name"] = name.Trim(), ["street"] = street.Trim(), ["zip"] = zip.Trim(), ["city"] = city.Trim(), ["country"] = country };
    }
    internal JArray Items() => new JArray(lines.Select(x => x.Payload()));
    internal JObject Payload(JObject address, JObject? billing, string rate, string note)
    {
        if (lines.Count == 0 || !Rates(address.S("country")).Any(r => r.S("id") == rate))
            throw new InvalidDataException("Für dieses Land ist keine passende Versandart gewählt.");
        return new JObject
        {
            ["kind"] = "cart",
            ["lines"] = Items(),
            ["address"] = address,
            ["billing"] = billing,
            ["rate"] = Id(rate),
            ["note"] = note.Trim()
        };
    }
    internal static void ApplyQuote(JObject item, JObject quote)
    {
        var delivery = quote.Obj("delivery");
        var quoted = delivery.Rows("lines");
        if (quoted.Count != item.Rows("lines").Count || quoted.Count == 0 || delivery.S("postage") == "" ||
            quoted.Any(x => x.S("amount") == "") || !quoted.Select(x => x.N("qty")).SequenceEqual(item.Rows("lines").Select(x => x.N("qty"))))
            throw new InvalidDataException("Der Preis konnte nicht für alle Artikel ermittelt werden.");
        item["expected"] = checked(delivery.N("postage") + quoted.Sum(l => l.N("amount")));
    }
}
