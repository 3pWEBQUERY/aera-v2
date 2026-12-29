using System.Net;
using Newtonsoft.Json.Linq;
using Ovateo;
using static Ovateo.Data;
static void Check(bool condition, string name)
{
    if (!condition) throw new Exception(name);
    Console.Error.WriteLine("OK  " + name);
}
static void Block(Action action, string name)
{
    try { action(); } catch (InvalidDataException) { Check(true, name); return; }
    throw new Exception(name);
}
static JObject Decode(string s) => Parse(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(s.Replace('-', '+').Replace('_', '/').PadRight((s.Length + 3) / 4 * 4, '='))));
static string GuidText() => Guid.NewGuid().ToString();
var roster = Enumerable.Range(1, 12).Select(i => "player" + i).ToArray();
var food = new JArray(
    new JObject { ["ingredients"] = new JArray(new JObject { ["amount"] = 125, ["unit"] = "g", ["title"] = "Mehl" }) },
    new JObject { ["ingredients"] = new JArray(new JObject { ["amount"] = 75, ["unit"] = "g", ["title"] = "mehl" }, new JObject { ["amount"] = 1, ["unit"] = "kg", ["title"] = "Mehl" }) },
    new JObject { ["changed"] = true, ["ingredients"] = new JArray(new JObject { ["amount"] = 3, ["unit"] = "kg", ["title"] = "Mehl" }) });
Check(Guides.Shopping(food).SequenceEqual(new[] { "200 g Mehl", "1 kg Mehl" }), "Einkaufsmenge nach Einheit, geänderte Rezepte auslassen");
var episode = JObject.FromObject(new { id = GuidText(), version = 2, content = new { steps = new[] { 1, 2, 3 } } });
var progress = Guides.Progress(episode, 1, new[] { 2, 0 }, 3, new DateTime(2027, 1, 2), "Öl");
Check(progress.S("planned_on") == "2027-01-02" && progress.Rows("done").First().Value<int>() == 0, "Folgen und Datumsformat");
Block(() => Guides.Progress(episode, 1, new[] { 3 }, 4, null, ""), "Schritt ausserhalb der Folge");
var magazine = JObject.FromObject(new { book = new { id = GuidText() }, frames = new[] { new { id = GuidText(), editorial = new { sections = new[] { "lineup", "squad", "community" } }, data = new { players = roster.Select(id => new { id }) } } } });
var issue = new Issue(magazine);
var stickers = JObject.FromObject(new { owner = GuidText(), editable = true });
var collect = issue.Collect(stickers, stickers.S("owner"), true, roster[0], roster[0]);
Check(collect.Rows("players").Count == 1 && collect.Flag("collect") && collect.S("stand") == issue.Frame.S("id"), "Sammelalbum aktualisiert nur die gewählten Karten");
Block(() => issue.Collect(stickers, GuidText(), true, roster[1]), "Album bei Kontowechsel gesperrt");
Block(() => issue.Collect(stickers, stickers.S("owner"), true, "foreign"), "Spieler aus fremder Ausgabe abgelehnt");
var quiz = JObject.FromObject(new { id = GuidText(), snapshot_id = issue.Frame.S("id"), eligible = true, rules = new { kind = "quiz", choices = new[] { "eins", "zwei" } } });
Check(issue.Answer(quiz, new JObject { ["choice"] = 0 }).S("round") == quiz.S("id"), "Quiz auf die richtige Ausgabe begrenzt");
Block(() => issue.Answer(quiz, new JObject { ["choice"] = -1 }), "Ungültige Antwort abgewiesen");
var lineup = issue.Lineup(roster.Take(11).ToArray(), roster[2], "4-4-2");
Check(lineup.Obj("body").Rows("players").Count == 11, "Vereinsheft und Aufstellung");
Block(() => issue.Lineup(roster.Take(11).ToArray(), roster.Last(), "4-4-2"), "Kapitän muss zur Aufstellung gehören");
Block(() => issue.Lineup(Enumerable.Repeat(roster[0], 11).ToArray(), roster[0], "4-4-2"), "Keine doppelten Spieler");
Block(() => new Issue(magazine, GuidText()), "Nur angeforderte Ausgabe öffnen");
magazine["retained"] = true;
Check(!new Issue(magazine).CanLineup, "Schreibschutz für archivierte Ausgaben");
var locked = Parse("{'offer':{'state':'open','currency':'CHF'},'locked':{'cheapest_offer':{'kind':'tier','price':{'currency':'CHF','amount_minor':150}}}}");
Check(PostPrice(locked)?.S("currency") == "CHF" && PostPrice(locked)?.Money() == "", "Einzelkauf trotz günstigerer Mitgliedschaft");
var individual = Parse("{'prices':[{'currency':'EUR','amount_minor':400},{'currency':'CHF','amount_minor':500,'model':'pay_what_you_want'}]}");
Check(PostPrice(locked, individual)?.N("amount_minor") == 500 && PostPrice(locked, individual)?.S("model") == "pay_what_you_want", "Einzelpreis und freie Preiswahl in der Angebotswährung");
Block(() => PostPrice(locked, new JObject()), "Fehlender Einzelpreis");
locked.Obj("locked").Obj("cheapest_offer")["kind"] = "purchase";
Check(PostPrice(locked)?.N("amount_minor") == 150, "Einzelpreis aus dem Beitragsangebot");
locked.Obj("offer")["state"] = "closed";
Check(PostPrice(locked) == null, "Geschlossenes Angebot");
var basket = new Cart();
string option = GuidText(), rate = GuidText();
var seller = JObject.FromObject(new { id = GuidText(), default_currency = "CHF" });
var variant = JObject.FromObject(new { id = GuidText(), price = 2000, left = 3 });
var product = JObject.FromObject(new
{
    id = GuidText(),
    goods = new
    {
        options = new[] { new { id = option, required = true, extra = 100 } },
        sale = 1900,
        member = true,
        discount = 10,
        rates = new[] { new { id = rate, countries = new[] { "CH", "DE" } } }
    }
});
var answers = new JObject { [option] = "Gravur" };
var line = new Cart.Line(product, variant, answers, 2);
answers[option] = "geändert";
Check(line.Unit() == 1800 && line.Answers.S(option) == "Gravur", "Warenkorb mit Personalisierung, Aktion und Mitgliederrabatt");
Block(() => basket.Add(seller, new Cart.Line(product, variant, new JObject(), 1)), "Pflichtfelder");
basket.Add(seller, line);
Block(() => basket.Add(seller, line), "Verfügbarer Bestand über mehrere Positionen");
Block(() => basket.Add(JObject.FromObject(new { id = GuidText() }), new Cart.Line(product, variant, answers, 1)), "Nur ein Anbieter pro Warenkorb");
Check(basket.Rates("de").Length == 1 && basket.Rates("FR").Length == 0, "Versandzonen");
JObject Destination(string country) => Cart.Address("Beispiel", "Testweg 2", "8000", "Zürich", country);
Block(() => basket.Payload(Destination("IT"), null, rate, ""), "Ungültige Versandart");
var cart = basket.Payload(Destination("ch"), null, rate, "");
var quote = Parse("{'desktop_checkout':true,'total':{'currency':'CHF','amount_minor':4000},'delivery':{'lines':[{'qty':2,'amount':3600}],'postage':400}}");
Cart.ApplyQuote(cart, quote);
Check(cart.N("expected") == 4000 && cart.Obj("address").S("country") == "CH", "Versandkosten und Preisabgleich");
var changed = (JObject)quote.DeepClone();
ValidateQuote(quote, changed);
var checkout = HostedCheckout(quote.Obj("total"));
Check(checkout.S("platform") == "windows" && checkout.N("amount_minor") == 4000 && checkout.S("currency") == "CHF" &&
    JToken.DeepEquals(quote, changed), "Windows-Rücksprung und unverändertes Angebot");
Block(() => HostedCheckout(Parse("{'currency':'CHF'}")), "Fehlender Checkout-Betrag");
Block(() => HostedCheckout(Parse("{'currency':'CHF','amount_minor':-10}")), "Negativer Checkout-Betrag");
changed.Obj("delivery")["postage"] = 450;
Block(() => ValidateQuote(quote, changed), "Geänderte Versandkosten");
changed.Obj("delivery").Rows("lines").Clear();
Block(() => Cart.ApplyQuote(cart, changed), "Unvollständiges Angebot");
basket.Remove(line);
Check(basket.Lines.Count == 0 && basket.Seller.Count == 0, "Warenkorb leeren");
var a = new Identity();
var b = new Identity();
var owner = GuidText(); var channel = GuidText(); var request = GuidText();
var room = JObject.FromObject(new { creator = channel, fan = owner, admin = false, peers = new[] { a.Public, b.Public }, waiting = 0 });
room.Rows("peers")[0]["me"] = true;
room.Rows("peers")[1]["admin"] = true;
const string pass = "Nur für Testdaten 123";
foreach (var group in new string?[] { null, GuidText() })
{
    var scope = group ?? "dm:" + channel;
    var file = Identity.SealFile(scope, GuidText(), "Grüsse.txt", "text/plain", System.Text.Encoding.UTF8.GetBytes("Hallo aus Windows"));
    var message = a.Seal("Grüezi 👋", room, group, new JArray(file.Secret));
    var post = Decode(Decode(message.Split('.')[1]).S("protected")).S("post");
    var row = JObject.FromObject(new { id = post, sender = a.Public, from_creator = false, seal = message, revision = 0 });
    Check(b.Open(row, room, group) == "Grüezi 👋", group == null ? "Direktnachricht" : "Gruppe");
    row["seq"] = 10;
    var reaction = a.React("👍", room, group, row);
    var response = JObject.FromObject(new { sender = a.Public, from_creator = false, seal = reaction });
    Check(b.Reaction(response, post, room, group) == "👍", "Reaktion in " + (group == null ? "Direktnachricht" : "Gruppe"));
    Block(() => b.Reaction(response, GuidText(), room, group), "Reaktion gehört zur richtigen Nachricht");
    if (group != null)
    {
        var updated = (JObject)row.DeepClone(); updated["mine"] = true;
        updated["seal"] = a.Edit("Korrigiert", room, group, updated, new JArray(file.Secret)); updated["revision"] = 1;
        Check(b.Open(updated, room, group) == "Korrigiert", "Gruppennachricht mit Anhang bearbeiten");
    }
    var attached = b.OpenMessage(row, room, group).Rows("files").Single();
    Check(System.Text.Encoding.UTF8.GetString(Identity.OpenFile(scope, attached, file.Bytes)) == "Hallo aus Windows", "Verschlüsselter Anhang");
    var reply = group == null ? new JValue(post) : new JValue(7);
    var quoted = a.Seal("Antwort", room, group, reply: reply);
    var quotedRow = JObject.FromObject(new { id = Decode(Decode(quoted.Split('.')[1]).S("protected")).S("post"), sender = a.Public, from_creator = false, seal = quoted, revision = 0 });
    quotedRow[group == null ? "reply_to_id" : "reply_seq"] = reply;
    Check(b.Open(quotedRow, room, group) == "Antwort", "Antwortzuordnung");
    Block(() => a.Open(row, room, GuidText()), "Kontextbindung");
    if (group == null)
    {
        var paid = a.Paid("Bezahlte Frage", room);
        var paidId = Decode(Decode(paid.Split('.')[1]).S("protected")).S("post");
        var paidRow = JObject.FromObject(new { id = paidId, sender = a.Public, from_creator = false, seal = paid, paid = new { } });
        Check(b.Open(paidRow, room, null) == "Bezahlte Frage", "Bezahlte Nachricht");
        var admin = (JObject)room.DeepClone(); admin["admin"] = true;
        admin.Rows("peers")[0]["me"] = false; admin.Rows("peers")[1]["me"] = true;
        var price = JObject.FromObject(new { currency = "CHF", amount_minor = 150 });
        var offer = b.Offer("Angebot", admin, new JArray(file.Secret), null, price);
        var offerId = Decode(Decode(offer.S("seal").Split('.')[1]).S("protected")).S("post");
        var offered = JObject.FromObject(new { id = offerId, sender = b.Public, from_creator = true, seal = offer.S("seal"), unlock = new { price, unlocked = false } });
        Check(a.OpenMessage(offered, room, null).Rows("files").Count == 0, "Gesperrter Anhang bleibt verborgen");
        offered.Obj("unlock")["unlocked"] = true;
        offered["file_seal"] = offer.S("file_seal");
        Check(a.OpenMessage(offered, room, null).Rows("files").Single().S("id") == file.Secret.S("id"), "Freigeschalteter Anhang");
        offered.Obj("unlock").Obj("price")["amount_minor"] = 250;
        Block(() => a.OpenMessage(offered, room, null), "Preisbindung des Anhangs");
        if (!args.Contains("--interop")) continue;
        Console.WriteLine(Newtonsoft.Json.JsonConvert.SerializeObject(new { lineup, reaction, collect, progress, paid, paidId, offer, offerId, cart, message, scope, attachment = Convert.ToBase64String(file.Bytes), post, room, registration = a.Registration(owner), backup = a.Backup(pass), pass, request, transfer = a.Transfer(owner, request, b.Public), code = Identity.PairCode(b.Public), target = b.Backup(pass) }));
        var answer = Parse(Console.ReadLine()!);
        Check(Identity.Restore(answer.S("backup"), pass, a.Kid).Kid == a.Kid, "Web-Sicherung");
        row["seal"] = answer.S("message"); row["id"] = answer.S("post");
        Check(b.Open(row, room, null) == "Hallo Windows", "Web-Nachricht");
        var fromWeb = b.OpenMessage(row, room, null).Rows("files").Single();
        Check(System.Text.Encoding.UTF8.GetString(Identity.OpenFile(scope, fromWeb, Convert.FromBase64String(answer.S("attachment")))) == "Hallo aus Web", "Web-Anhang");
        Check(b.Receive(answer.S("transfer"), owner, request, a.Public).Kid == a.Kid, "Gerätesynchronisierung mit Web");
    }
}
Check(Identity.Restore(a.Backup(pass), pass, a.Kid).Kid == a.Kid, "Sicherung");
Check(b.Receive(a.Transfer(owner, request, b.Public), owner, request, a.Public).Kid == a.Kid, "Kopplung");
Check(Areas.Count(x => x.Admin) >= 12 && Areas.Count(x => !x.Admin) >= 84 && Forms.Value.Count >= 250 && Help.Value.Count > 0, "Studio, Verwaltung und Hilfe");
var team = Parse("{'team':{'roles':['editorial']}}");
Check(Areas.Single(x => x.Path == "/posts").Visible(team) && !Areas.Single(x => x.Path == "/payouts").Visible(team), "Teamrechte");
var number = Parse("{'type':'integer','required':true,'minimum':10,'maximum':100}");
Check(FormValue.ParseValue(number, "15", "Preis")!.Value<int>() == 15, "Zahleneingabe");
Block(() => FormValue.ParseValue(number, "15,2", "Preis"), "Ganze Beträge");
Block(() => FormValue.ParseValue(number, "101", "Preis"), "Grenzwerte");
Block(() => FormValue.ParseValue(Parse("{'type':'string','format':'date'}"), "2027-02-30", "Datum"), "Kalenderdatum");
Check(FormValue.Allowed(Forms.Value.Obj("post /posts"), team) && !FormValue.Allowed(Forms.Value.Obj("post /tiers"), team), "Schreibrechte");
Check(Help.Value.Obj("de").Rows("articles").Count > 40, "Hilfeartikel");
Check(Token(Origin + "/anmelden/link#" + new string('a', 43)).Length == 43, "E-Mail-Link");
Block(() => Endpoint("/posts/../me"), "Pfadprüfung");
Block(() => Token("https://example.org/anmelden/link#" + new string('a', 43)), "Anmeldeherkunft");
Block(() => PaymentUri("https://example.org/c/pay/cs_123"), "Zahlungsherkunft");
var auth = new SignInFlow();
var callback = SignInFlow.Scheme + "://signin?state=" + auth.State + "&code=" + new string('a', 43);
var start = auth.Start("google");
Check(start.Host == "ovateo.com" && start.AbsolutePath == "/v1/auth/oauth/google/start" && auth.Start("apple").AbsolutePath == "/v1/auth/oauth/apple/start", "Zugelassene Anmeldeanbieter");
Block(() => auth.Start("external"), "Unbekannter Anmeldeanbieter");
Block(() => auth.Exchange(callback.Replace(auth.State, new string('x', 43))), "Fremde OAuth-Antwort");
Block(() => auth.Exchange(callback + "&code=twice"), "Doppelter Rückgabewert");
Block(() => auth.Exchange(callback.Replace("signin?", "signin.example?")), "Fremdes Anmeldeziel");
var exchange = auth.Exchange(callback);
var hash = SignInFlow.Encode(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(exchange.S("verifier"))));
Check(start.Query.Contains("ios_challenge=" + hash) && !start.Query.Contains(exchange.S("verifier")), "PKCE für native Anmeldung");
Block(() => auth.Exchange(callback), "Anmeldeantwort nur einmal einlösen");
var assertion = JObject.FromObject(new { challenge_id = GuidText(), public_key = new { rpId = "ovateo.com", rp = new { id = "ovateo.com" }, challenge = auth.State } });
Check(Parse(System.Text.Encoding.UTF8.GetString(SignInFlow.ClientData(assertion, false))).S("type") == "webauthn.get", "Passkey-Anmeldung");
Check(Parse(System.Text.Encoding.UTF8.GetString(SignInFlow.ClientData(assertion, true))).S("type") == "webauthn.create", "Passkey-Erstellung");
assertion.Obj("public_key")["rpId"] = "example.org";
Block(() => SignInFlow.ClientData(assertion, false), "Passkey auf Ovateo beschränken");
foreach (var path in new[] { "/auth/ios/exchange", "/auth/passkeys/verify" })
{
    using var login = new Api(null, _ => { }, new HttpClient(new Fake()));
    await login.Send(path, "POST", new { });
    Check(login.SignedIn, "Neue Sitzung über " + path);
}
string? store = null;
using var api = new Api(null, x => store = x, new HttpClient(new Fake()));
await api.Send("/auth/email-link/verify", "POST", new { token = "sample" });
Check(store != null && api.SignedIn && (await api.Send("/me", "PATCH", new { name = "Test" })).Flag("accepted"), "Sitzung und CSRF");
api.Forget(); Check(store == null && !api.SignedIn, "Abmelden");
if (args.Contains("--live"))
{
    using var live = new Api(null, _ => { });
    var books = await live.Send("/fm/index");
    if (books.Rows().Any(x => x.S("handle") == "gamex" && x.S("slug") == "demo"))
    {
        var demo = new Issue(await live.Send("/fm/read?handle=gamex&slug=demo"));
        Check(demo.Book.S("slug") == "demo" && demo.Frame.S("id") != "" && demo.Has("cover"), "Live-Vereinsheft");
    }
    var creators = await live.Send("/creators?limit=2");
    Check(creators.Rows().Count > 0, "Live-Suche");
    var picture = creators.Rows().Select(x => x.Obj("cover").S("url")).FirstOrDefault(x => x != "");
    if (picture != null) Check((await live.Bytes(ImageUri(picture), default)).Length > 1000, "Live-Titelbild");
    var slug = Id(creators.Rows().First()!.S("handle"));
    Check((await live.Send("/creators/" + slug)).Obj("creator").S("handle") == slug, "Live-Profil");
    Check((await live.Send("/creators/" + slug + "/posts?limit=2"))["items"] is JArray, "Live-Beiträge");
}
class Fake : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        var response = new HttpResponseMessage(HttpStatusCode.OK);
        if (req.RequestUri!.AbsolutePath is "/v1/auth/email-link/verify" or "/v1/auth/ios/exchange" or "/v1/auth/passkeys/verify")
        {
            response.Headers.TryAddWithoutValidation("Set-Cookie", new[] { "session=abc; HttpOnly; Secure; Path=/; Max-Age=7200; SameSite=Lax", "csrf=xyz; Secure; Path=/; Max-Age=7200; SameSite=Lax" });
            response.Content = new StringContent("{}");
        }
        else if (req.Headers.GetValues("Cookie").Single() == "session=abc; csrf=xyz" && req.Headers.GetValues("Origin").Single() == Origin && req.Headers.GetValues("X-CSRF-Token").Single() == "xyz")
        {
            response.Content = new StringContent("{\"accepted\":true}");
        }
        return Task.FromResult(response);
    }
}
