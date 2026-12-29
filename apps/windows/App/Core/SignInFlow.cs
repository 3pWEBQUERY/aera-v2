using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
namespace Ovateo;

// Ovateo's native handoff is shared with iOS and macOS. Only the initiating process holds the verifier.
internal sealed class SignInFlow
{
    internal const string Scheme = "com.ovateo.members.auth";
    internal readonly string State = RandomValue();
    readonly string verifier = RandomValue();
    readonly DateTime deadline = DateTime.UtcNow.AddMinutes(5);
    bool used;
    internal static string Encode(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    internal static byte[] Decode(string value)
    {
        if (value.Length > 2000 || !Regex.IsMatch(value, @"\A[a-zA-Z0-9_-]+\z")) throw new InvalidDataException("Ungültige Anmeldedaten.");
        return Convert.FromBase64String(value.Replace('-', '+').Replace('_', '/').PadRight((value.Length + 3) / 4 * 4, '='));
    }
    static string RandomValue()
    {
        using var random = RandomNumberGenerator.Create();
        var bytes = new byte[32]; random.GetBytes(bytes); return Encode(bytes);
    }
    internal Uri Start(string provider)
    {
        if (provider is not ("apple" or "google")) throw new InvalidDataException();
        using var hash = SHA256.Create(); var challenge = Encode(hash.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        return Endpoint("/auth/oauth/" + provider + "/start?ios_challenge=" + challenge + "&ios_state=" + State);
    }
    internal static bool IsCallback(string value) => value.Length <= 256 && Regex.IsMatch(value,
        @"\Acom\.ovateo\.members\.auth://signin/?\?state=[a-zA-Z0-9_-]{43}&(code=[a-zA-Z0-9_-]{43}|error=[a-z_]{1,32})\z");
    internal JObject Exchange(string value)
    {
        if (used || DateTime.UtcNow > deadline || !IsCallback(value) || !value.Contains("?state=" + State + "&"))
            throw new InvalidDataException("Diese Rückmeldung gehört zu keiner aktiven Anmeldung.");
        used = true;
        var result = value.Split('&').Last().Split('=');
        if (result[0] == "error") throw new InvalidDataException(result[1] switch
        {
            "gesendet" => "Bitte bestätige die Anmeldung mit dem Link aus deiner E-Mail.",
            "abgebrochen" => "Anmeldung abgebrochen.",
            _ => "Anmeldung fehlgeschlagen. Versuche es erneut."
        });
        return new JObject { ["code"] = result[1], ["verifier"] = verifier };
    }
    internal static byte[] ClientData(JObject challenge, bool register)
    {
        var options = challenge.Obj("public_key");
        var rp = register ? options.Obj("rp").S("id") : options.S("rpId");
        if (!Guid.TryParseExact(challenge.S("challenge_id"), "D", out _) || rp != new Uri(Origin).Host ||
            Decode(options.S("challenge")).Length < 16)
            throw new InvalidDataException("Ungültige Passkey-Anfrage.");
        return Encoding.UTF8.GetBytes(JsonConvert.SerializeObject(new { type = register ? "webauthn.create" : "webauthn.get", challenge = options.S("challenge"), origin = Origin, crossOrigin = false }));
    }
}
