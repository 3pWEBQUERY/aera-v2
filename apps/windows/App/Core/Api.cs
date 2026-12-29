using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Linq;
using System.Globalization;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;

namespace Ovateo;

internal sealed class Problem : Exception
{
    public readonly string Code;
    public Problem(string code, int status) : base(code switch
    {
        "passkey_invalid" or "passkey_unknown" => "Der Passkey konnte nicht bestätigt werden. Verwende einen anderen Passkey oder melde dich mit E-Mail an.",
        "last_factor" => "Für dieses Konto muss mindestens ein zweiter Faktor eingerichtet bleiben.",
        "login_expired" => "Bitte beginne die Anmeldung erneut.",
        "link_invalid" => "Der Link ist abgelaufen oder bereits eingelöst. Fordere einen neuen an.",
        "mfa_required" => "Bestätige die Anmeldung mit dem zweiten Faktor.",
        "csrf_token_invalid" => "Bitte melde dich erneut an.",
        "room_closed" => "Der Raum ist nur rund um den gebuchten Termin geöffnet.",
        "room_removed" => "Du wurdest aus diesem Raum entfernt.",
        "page_offline" => "Veröffentliche zuerst deine Creator-Seite.",
        "price_changed" => "Der Preis hat sich geändert. Prüfe das Angebot erneut.",
        "not_for_sale" => "Das Angebot ist nicht mehr verfügbar.",
        "plan_required" => "Dein Tarif enthält diese Funktion nicht.",
        _ => status switch
        {
            401 => "Bitte melde dich erneut an.",
            403 => "Dir fehlt die Berechtigung für diese Aktion.",
            404 => "Dieser Inhalt ist nicht verfügbar.",
            429 => "Zu viele Anfragen. Warte kurz und versuche es erneut.",
            409 => "Der Stand hat sich geändert. Aktualisiere die Ansicht.",
            400 or 422 => "Prüfe bitte deine Angaben. " + code,
            _ => "Ovateo ist gerade nicht erreichbar. Bitte versuche es erneut."
        }
    })
    { Code = status == 401 && code != "login_expired" || code == "csrf_token_invalid" ? "expired" : code; }
}

internal sealed class Api : IDisposable
{
    private readonly HttpClient http;
    private readonly Action<string?> store;
    private string? cookie;
    public bool SignedIn => cookie != null;
    public string Language = "de";
    internal static HttpClient Client() => new HttpClient(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
    })
    { Timeout = TimeSpan.FromSeconds(35), MaxResponseContentBufferSize = 24 * 1024 * 1024 };
    public Api(string? saved, Action<string?> store, HttpClient? client = null)
    {
        http = client ?? Client();
        this.store = store;
        if (saved != null && ParseCookies(saved) != null) cookie = saved;
    }
    internal static string? ParseCookies(string value)
    {
        var jar = new CookieContainer();
        var site = new Uri(Origin);
        foreach (var line in value.Split('\n')) jar.SetCookies(site, line);
        var all = jar.GetCookies(site);
        var a = all["session"]; var b = all["csrf"];
        return a != null && b != null && a.Path == "/" && b.Path == "/" && a.Value.Length > 0 && b.Value.Length > 0
            ? "session=" + a.Value + "; csrf=" + b.Value : null;
    }
    public async Task<ClientWebSocket> Connect(string path, CancellationToken ct)
    {
        var saved = cookie;
        var pair = saved == null ? null : ParseCookies(saved);
        if (pair == null) throw new Problem("expired", 401);
        var endpoint = new UriBuilder(Endpoint(path)) { Scheme = "wss", Port = -1 }.Uri;
        var socket = new ClientWebSocket();
        try
        {
            socket.Options.Cookies = new CookieContainer();
            foreach (var part in pair.Split(';')) socket.Options.Cookies.SetCookies(new Uri(Origin), part.Trim());
            socket.Options.SetRequestHeader("Origin", Origin);
            await socket.ConnectAsync(endpoint, ct);
            if (cookie != saved || ct.IsCancellationRequested) throw new OperationCanceledException();
            return socket;
        }
        catch { socket.Dispose(); throw; }
    }
    public static async Task<JObject> Receive(ClientWebSocket socket, CancellationToken ct)
    {
        var buffer = new byte[8192];
        using var data = new MemoryStream();
        while (true)
        {
            var part = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), ct);
            if (part.MessageType != WebSocketMessageType.Text || data.Length + part.Count > 131072)
                throw new IOException("Die Live-Verbindung wurde beendet.");
            data.Write(buffer, 0, part.Count);
            if (part.EndOfMessage) return Parse(Encoding.UTF8.GetString(data.ToArray()));
        }
    }
    public void Forget() { cookie = null; store(null); }
    public string Marker => Fingerprint(cookie ?? "");
    public static string Fingerprint(string text)
    {
        using var sha = SHA256.Create();
        return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(text))).Replace("-", "");
    }
    // Use the same single-use work token as the existing Ovateo clients.
    internal static string RequestProof(string path, CancellationToken ct)
    {
        var random = new byte[8]; using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(random);
        var prefix = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture) + "." +
            BitConverter.ToUInt64(random, 0).ToString(CultureInfo.InvariantCulture) + ".";
        using var sha = SHA256.Create();
        for (int i = 0; ; i++)
        {
            ct.ThrowIfCancellationRequested();
            var value = prefix + i.ToString(CultureInfo.InvariantCulture);
            var digest = sha.ComputeHash(Encoding.UTF8.GetBytes(path + "." + value));
            if (digest[0] == 0 && digest[1] < 2) return value;
        }
    }
    private HttpRequestMessage Request(Uri uri, string method, object? body, string? key)
    {
        var msg = new HttpRequestMessage(new HttpMethod(method), uri);
        msg.Headers.UserAgent.ParseAdd("OvateoWindows/2.0 (Windows)");
        msg.Headers.AcceptLanguage.ParseAdd(Language);
        var pair = cookie == null ? null : ParseCookies(cookie);
        if (cookie != null && pair == null) throw new Problem("expired", 401);
        if (pair != null) msg.Headers.Add("Cookie", pair);
        if (method != "GET")
        {
            msg.Headers.Add("Origin", Origin);
            msg.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString());
            if (pair != null) msg.Headers.Add("X-CSRF-Token", Uri.UnescapeDataString(pair.Substring(pair.IndexOf("; csrf=", StringComparison.Ordinal) + 7)));
            if (body != null) msg.Content = new StringContent(JsonConvert.SerializeObject(body), Encoding.UTF8, "application/json");
        }
        return msg;
    }
    public async Task<JObject> Send(string path, string method = "GET", object? body = null, CancellationToken ct = default, string? key = null)
    {
        var before = cookie;
        using var req = Request(Endpoint(path), method, body, key);
        if (path == "/auth/email-link" || (path == "/checkout" && !SignedIn))
            req.Headers.Add("X-Aera-Proof", await Task.Run(() => RequestProof(path, ct), ct));
        using var res = await http.SendAsync(req, ct);
        var raw = await res.Content.ReadAsStringAsync();
        ct.ThrowIfCancellationRequested();
        if (cookie != before) throw new OperationCanceledException();
        if (!res.IsSuccessStatusCode)
        {
            string code = "";
            try { code = Parse(raw).S("code"); } catch (JsonException) { }
            throw new Problem(code, (int)res.StatusCode);
        }
        var data = string.IsNullOrWhiteSpace(raw) ? new JObject() : Parse(raw);
        if (path is "/auth/email-link/verify" or "/auth/ios/exchange" or "/auth/passkeys/verify")
        {
            if (!res.Headers.TryGetValues("Set-Cookie", out var values)) throw new InvalidDataException("Anmeldung fehlgeschlagen.");
            var lines = string.Join("\n", values.Where(v => v.StartsWith("session=", StringComparison.Ordinal) || v.StartsWith("csrf=", StringComparison.Ordinal)));
            if (ParseCookies(lines) == null) throw new InvalidDataException("Sitzungsdaten fehlen.");
            store(lines); cookie = lines;
        }
        return data;
    }
    public async Task<byte[]> Bytes(Uri uri, CancellationToken ct)
    {
        if (uri.Host != "ovateo.com" || uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo != "" ||
            (!uri.AbsolutePath.StartsWith("/v1/", StringComparison.Ordinal) && !uri.AbsolutePath.StartsWith("/avatare/", StringComparison.Ordinal)))
            throw new InvalidDataException();
        using var req = Request(uri, "GET", null, null);
        using var res = await http.SendAsync(req, ct);
        res.EnsureSuccessStatusCode();
        return await res.Content.ReadAsByteArrayAsync();
    }
    public void Dispose() => http.Dispose();
}
