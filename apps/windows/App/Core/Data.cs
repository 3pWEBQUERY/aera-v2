using System;
using System.Globalization;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Ovateo;

internal static class Data
{
    internal const string Origin = "https://ovateo.com";
    internal static Stream Resource(string name) => typeof(Data).Assembly.GetManifestResourceStream(name)
        ?? throw new InvalidDataException("Ressource fehlt: " + name);
    internal static string Read(string name)
    {
        using var reader = new StreamReader(Resource(name));
        return reader.ReadToEnd();
    }
    internal static JObject Parse(string json)
    {
        using var reader = new JsonTextReader(new StringReader(json)) { DateParseHandling = DateParseHandling.None, MaxDepth = 64 };
        var root = JToken.Load(reader); return root as JObject ?? new JObject { ["items"] = root };
    }
    internal static string S(this JToken? o, string key = "")
    {
        var v = key == "" ? o : (o as JObject)?[key];
        return v is JValue && v.Type != JTokenType.Null ? v.ToString() : "";
    }
    internal static string FirstText(this JToken? o, params string[] keys) =>
        keys.Select(k => o.S(k)).FirstOrDefault(x => x.Length > 0) ?? "";
    internal static bool Flag(this JToken? o, string k) => o.S(k).Equals("true", StringComparison.OrdinalIgnoreCase);
    internal static JObject Obj(this JToken? o, string k) => (o as JObject)?[k] as JObject ?? new JObject();
    internal static JArray Rows(this JToken? o, string k = "items") => (o as JObject)?[k] as JArray ?? new JArray();
    internal static int N(this JToken? o, string k) => int.TryParse(o.S(k), out int n) ? n : 0;
    internal static string Title(this JToken? o)
    {
        var s = o.FirstText("title", "name", "subject", "display_name", "label", "question", "headline", "file_name", "handle", "email", "code", "number", "key", "event", "kind", "type");
        if (s != "") return s;
        foreach (var k in new[] { "creator", "fan", "user", "author", "post", "product", "tier", "campaign", "comment", "person", "partner" })
            if (o.Obj(k).FirstText("name", "display_name", "title", "email", "body") is { Length: > 0 } n) return n;
        return o.FirstText("message", "body", "description", "status", "id");
    }
    internal static string DateText(string s) => DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d)
        ? d.ToLocalTime().ToString("dd.MM.yyyy · HH:mm") : s;
    internal static string Money(this JToken? item) => item.S("amount_minor") != "" && item.S("currency") != ""
        ? item.S("currency") + " " + (item.N("amount_minor") / 100m).ToString("0.00", CultureInfo.InvariantCulture) : "";
    internal static string Q(string v) => Uri.EscapeDataString(v);
    internal static string Id(string v) => Regex.IsMatch(v, @"\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}\z") ? v
        : throw new InvalidDataException("Dieser Eintrag hat keine gültige Kennung.");
    internal static string Param(string path, string key, string value) => value == "" ? path :
        path + (path.Contains("?") ? "&" : "?") + key + "=" + Q(value);
    internal static Uri Endpoint(string path)
    {
        if (!Regex.IsMatch(path, @"\A/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_.-]+)*(?:\?[^#\\\s]*)?\z") ||
            path.Split('?')[0].Split('/').Any(x => x is "." or "..")) throw new InvalidDataException("Ungültiger Pfad.");
        return new Uri(Origin + "/v1" + path);
    }
    internal static Uri Secure(string value)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.IsLoopback || uri.HostNameType != UriHostNameType.Dns)
            throw new InvalidDataException("Ungültige Adresse.");
        return uri;
    }
    internal static Uri ImageUri(string value)
    {
        var uri = Secure(value.StartsWith("/", StringComparison.Ordinal) ? Origin + value : value);
        if (uri.Host != "ovateo.com" || !(uri.AbsolutePath.StartsWith("/v1/images/", StringComparison.Ordinal) ||
            uri.AbsolutePath.StartsWith("/avatare/", StringComparison.Ordinal))) throw new InvalidDataException();
        return uri;
    }
    internal static JObject? PostPrice(JObject post, JObject? quote = null)
    {
        var offer = post.Obj("offer");
        if (offer.S("state") != "open" || offer.S("currency") == "") return null;
        var cheapest = post.Obj("locked").Obj("cheapest_offer");
        if (cheapest.S("kind") == "purchase" && cheapest.Obj("price").S("currency") == offer.S("currency")) return cheapest.Obj("price");
        var price = quote.Rows("prices").OfType<JObject>().FirstOrDefault(x => x.S("currency") == offer.S("currency"));
        if (quote != null && price == null) throw new InvalidDataException("Für diesen Beitrag ist derzeit kein Einzelkauf möglich.");
        return price ?? new JObject { ["currency"] = offer.S("currency") };
    }
    internal static void ValidateQuote(JObject quote, JObject latest)
    {
        if (!latest.Flag("desktop_checkout") || new[] { "total", "item_label", "discount", "credit", "tax", "prices", "delivery" }.Any(k => !JToken.DeepEquals(latest[k], quote[k])) ||
            latest.Obj("trial").N("days") != quote.Obj("trial").N("days") || !JToken.DeepEquals(latest.Obj("trial")["then"], quote.Obj("trial")["then"]))
            throw new InvalidDataException("Das Angebot hat sich geändert. Lade den Preis erneut.");
    }
    internal const string CheckoutPlatform = "windows";
    internal static JObject HostedCheckout(JObject total)
    {
        if (total["amount_minor"]?.Type != JTokenType.Integer || !int.TryParse(total.S("amount_minor"), out int amount) ||
            amount < 0 || total.S("currency") is not ("CHF" or "EUR" or "USD"))
            throw new InvalidDataException("Ungültiger Gesamtbetrag.");
        return new JObject { ["amount_minor"] = amount, ["currency"] = total.S("currency"), ["platform"] = CheckoutPlatform };
    }
    internal static Uri PaymentUri(string value)
    {
        var uri = Secure(value);
        if (uri.Host != "checkout.stripe.com" || !Regex.IsMatch(uri.AbsolutePath, @"^/c/pay/cs_[a-zA-Z0-9_-]+$"))
            throw new InvalidDataException("Die Zahlungsadresse ist ungültig.");
        return uri;
    }
    internal static string Token(string value)
    {
        var uri = Secure(value.Trim());
        if (uri.Host != "ovateo.com" || uri.AbsolutePath != "/anmelden/link" ||
            !Regex.IsMatch(uri.Fragment, @"\A#[a-zA-Z0-9_-]{43}\z")) throw new InvalidDataException("Füge den vollständigen Link aus deiner E-Mail ein.");
        return uri.Fragment.Substring(1);
    }
    internal static string Body(this JToken o) => string.Join("\n\n", o.Rows("blocks")
        .Select(b => b.Obj("content").S("text")).Where(s => s != ""));
    internal static readonly Lazy<JObject> Forms = new Lazy<JObject>(() => Parse(Read("StudioForms.json")));
    internal static readonly Lazy<JObject> Help = new Lazy<JObject>(() => Parse(Read("Help.json")));
    internal static readonly Area[] Areas = Read("Studio.tsv").Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)
        .Select(x => new Area(x.Split('\t'))).ToArray();
}

internal sealed class Area
{
    public readonly string Group, Name, Path, Role;
    public Area(string[] parts) { Group = parts[0]; Name = parts[1]; Path = parts[2]; Role = parts[3]; }
    public bool Admin => Path.StartsWith("/admin/", StringComparison.Ordinal);
    public bool Visible(JObject user)
    {
        var roles = user.Rows("roles").Values<string>().ToArray();
        if (Admin) return roles.Contains("admin") || (Group == "Moderation" && roles.Contains("moderator"));
        if (!(user["team"] is JObject team)) return user.S("creator_id") != "";
        var r = team.Rows("roles").Values<string>().ToArray();
        return Role == "any" || r.Contains(Role) || (Path == "/creators/me/video-usage" && r.Contains("inbox"))
            || (Path == "/fm/studio" && (r.Contains("finance") || r.Contains("moderation")));
    }
}
