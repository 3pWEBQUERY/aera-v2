using System;
using System.IO;
using System.Text;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Org.BouncyCastle.Asn1.Sec;
using Org.BouncyCastle.Crypto;
using Org.BouncyCastle.Crypto.Agreement;
using Org.BouncyCastle.Crypto.Digests;
using Org.BouncyCastle.Crypto.Engines;
using Org.BouncyCastle.Crypto.Generators;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Security;
using Org.BouncyCastle.Utilities;
using Org.BouncyCastle.Math;
using static Ovateo.Data;

namespace Ovateo;

// Wire protocol shared with packages/core/src/group-seal.ts. No network or disk access here.
internal sealed class Identity
{
    const string Type = "ovateo.group.v1", Sync = "ovateo.inbox.sync.v1", Wrap = "ECDH-ES+A256KW", Password = "PBES2-HS512+A256KW";
    static readonly ECDomainParameters Curve = new ECDomainParameters(SecNamedCurves.GetByName("secp256r1"));
    static readonly SecureRandom Random = new SecureRandom();
    readonly ECPrivateKeyParameters encryption, signing;
    public JObject Public { get; }
    public string Kid => Public.S("kid");
    internal static void Require(bool ok) { if (!ok) throw new InvalidDataException("Die Postfachdaten konnten nicht überprüft werden."); }
    static byte[] Bytes(string s) => Encoding.UTF8.GetBytes(s);
    static byte[] Pack(object value) => Bytes(JsonConvert.SerializeObject(value, Formatting.None));
    static string B64(byte[] data) => Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    static byte[] Raw(string value)
    {
        var bytes = Convert.FromBase64String(value.Replace('-', '+').Replace('_', '/').PadRight(((value.Length + 3) / 4) * 4, '='));
        Require(value.Length > 0 && B64(bytes) == value); return bytes;
    }
    static JObject Json(string part) => Parse(Encoding.UTF8.GetString(Raw(part)));
    static byte[] Hash(byte[] b) => DigestUtilities.CalculateDigest("SHA-256", b);
    static byte[] RandomBytes(int count) => SecureRandom.GetNextBytes(Random, count);
    static ECPrivateKeyParameters NewKey()
    {
        var g = new ECKeyPairGenerator(); g.Init(new ECKeyGenerationParameters(Curve, Random)); return (ECPrivateKeyParameters)g.GenerateKeyPair().Private;
    }
    static byte[] Point(ECPrivateKeyParameters key) =>
        new Org.BouncyCastle.Math.EC.Multiplier.FixedPointCombMultiplier().Multiply(Curve.G, key.D).GetEncoded(false);
    static ECPublicKeyParameters ReadPoint(string s)
    {
        var point = Raw(s); Require(point.Length == 65 && point[0] == 4);
        return new ECPublicKeyParameters(Curve.Curve.DecodePoint(point), Curve);
    }
    static string Identifier(string enc, string sign)
    {
        Require(enc != sign); return B64(Hash(Pack(new[] { Type, enc, sign })));
    }
    static void Validate(JToken who)
    {
        Require(Identifier(who.S("enc"), who.S("sign")) == who.S("kid")); ReadPoint(who.S("enc")); ReadPoint(who.S("sign"));
    }
    public Identity() : this(NewKey(), NewKey()) { }
    Identity(ECPrivateKeyParameters enc, ECPrivateKeyParameters sign)
    {
        encryption = enc; signing = sign;
        var a = B64(Point(enc)); var b = B64(Point(sign));
        Public = new JObject { ["kid"] = Identifier(a, b), ["enc"] = a, ["sign"] = b };
    }
    static JObject Jwk(ECPrivateKeyParameters key, bool secret = false)
    {
        var bytes = Point(key);
        var result = new JObject { ["kty"] = "EC", ["crv"] = "P-256", ["x"] = B64(bytes.Skip(1).Take(32).ToArray()), ["y"] = B64(bytes.Skip(33).ToArray()) };
        if (secret) result["d"] = B64(BigIntegers.AsUnsignedByteArray(32, key.D)); return result;
    }
    public string Serialize() => JsonConvert.SerializeObject(new { @public = Public, enc = Jwk(encryption, true), sign = Jwk(signing, true) });
    public static Identity Load(string serialized, string expected)
    {
        var data = Parse(serialized);
        ECPrivateKeyParameters Key(string name) => new ECPrivateKeyParameters(new BigInteger(1, Raw(data.Obj(name).S("d"))), Curve);
        var identity = new Identity(Key("enc"), Key("sign"));
        Require(identity.Kid == expected && data.Obj("public").S("kid") == expected); return identity;
    }
    string Signed(object value, string typ)
    {
        var message = B64(Pack(new { alg = "ES256", typ, kid = Kid })) + "." + B64(Pack(value));
        var signer = SignerUtilities.GetSigner("SHA-256withPLAIN-ECDSA");
        signer.Init(true, new ParametersWithRandom(signing, Random)); var data = Bytes(message);
        signer.BlockUpdate(data, 0, data.Length); return message + "." + B64(signer.GenerateSignature());
    }
    static JObject Verify(string wire, JToken sender, string typ)
    {
        Validate(sender); var parts = wire.Split('.'); Require(wire.Length < 160001 && parts.Length == 3);
        var header = Json(parts[0]); Require(header.S("alg") == "ES256" && header.S("typ") == typ && header.S("kid") == sender.S("kid"));
        var verifier = SignerUtilities.GetSigner("SHA-256withPLAIN-ECDSA"); verifier.Init(false, ReadPoint(sender.S("sign")));
        var data = Bytes(parts[0] + "." + parts[1]); verifier.BlockUpdate(data, 0, data.Length);
        var signature = Raw(parts[2]); Require(signature.Length == 64 && verifier.VerifySignature(signature)); return Json(parts[1]);
    }
    public object Registration(string owner, string? previous = null) => new { owner, previous, key = Public, proof = Signed(new[] { owner, previous, Kid }, Type + ".register") };
    static byte[] Agreement(ECPrivateKeyParameters local, ECPublicKeyParameters other)
    {
        var agreement = new ECDHBasicAgreement(); agreement.Init(local);
        var shared = BigIntegers.AsUnsignedByteArray(32, agreement.CalculateAgreement(other));
        // JOSE Concat KDF for the 256-bit key wrap, RFC 7518 section 4.6.2.
        return Hash(Arrays.ConcatenateAll(new byte[] { 0, 0, 0, 1 }, shared, new byte[] { 0, 0, 0, (byte)Wrap.Length }, Bytes(Wrap), new byte[] { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0 }));
    }
    byte[] Shared(JObject epk)
    {
        Require(epk.S("kty") == "EC" && epk.S("crv") == "P-256" && epk.S("x").Length == 43 && epk.S("y").Length == 43);
        return Agreement(encryption, ReadPoint(B64(Arrays.ConcatenateAll(new byte[] { 4 }, Raw(epk.S("x")), Raw(epk.S("y"))))));
    }
    static byte[] KeyWrap(bool seal, byte[] key, byte[] input)
    {
        Require(key.Length == 32 && input.Length == (seal ? 32 : 40));
        var cipher = new AesWrapEngine(); cipher.Init(seal, new KeyParameter(key));
        return seal ? cipher.Wrap(input, 0, input.Length) : cipher.Unwrap(input, 0, input.Length);
    }
    static byte[] Gcm(bool encrypt, byte[] key, byte[] iv, string header, byte[] payload)
    {
        Require(iv.Length == 12 && key.Length == 32);
        var cipher = CipherUtilities.GetCipher("AES/GCM/NoPadding");
        cipher.Init(encrypt, new AeadParameters(new KeyParameter(key), 128, iv, Bytes(header)));
        return cipher.DoFinal(payload);
    }
    internal const int FileLimit = 50 * 1024 * 1024;
    static string FileBinding(string scope, string id) => JsonConvert.SerializeObject(new[] { Type, scope, id });
    public static (JObject Secret, byte[] Bytes) SealFile(string scope, string id, string name, string mime, byte[] file)
    {
        Require(Guid.TryParseExact(id, "D", out _) && name.Length is > 0 and <= 200 && mime.Length <= 100 && file.Length is > 0 and <= FileLimit);
        var key = RandomBytes(32); var iv = RandomBytes(12);
        var meta = JObject.FromObject(new { id, key = B64(key), iv = B64(iv), name, type = mime, bytes = file.Length });
        return (meta, Gcm(true, key, iv, FileBinding(scope, id), file));
    }
    public static byte[] OpenFile(string scope, JToken secret, byte[] bytes)
    {
        Require(secret.N("bytes") is > 0 and <= FileLimit && bytes.Length == secret.N("bytes") + 16 && Guid.TryParseExact(secret.S("id"), "D", out _));
        return Gcm(false, Raw(secret.S("key")), Raw(secret.S("iv")), FileBinding(scope, secret.S("id")), bytes);
    }
    public string Seal(string text, JObject room, string? group, JArray? files = null, JToken? reply = null)
        => Protect(text, room, group, files, reply, "message", null, Guid.NewGuid().ToString());
    public string Paid(string text, JObject room)
    {
        Require(!room.Flag("admin"));
        return Protect(text, room, null, null, null, "paid", null, Guid.NewGuid().ToString());
    }
    public JObject Offer(string text, JObject room, JArray files, JToken? reply, JObject price)
    {
        Require(room.Flag("admin") && files.Count > 0 && price.N("amount_minor") is >= 100 and <= 100000 && price.S("currency") is "CHF" or "EUR" or "USD");
        var post = Guid.NewGuid().ToString();
        var tag = price.S("currency") + "-" + price.S("amount_minor");
        return new JObject
        {
            ["seal"] = Protect(text, room, null, null, reply, "offer", tag, post),
            ["file_seal"] = Protect("", room, null, files, reply, "files", tag, post),
            ["unlock_price"] = price
        };
    }
    public static readonly string[] Reactions = { "❤️", "👍", "😂", "😮", "😢", "🔥", "👏" };
    public string React(string emoji, JObject room, string? group, JToken row)
    {
        Require(Reactions.Contains(emoji) && !row.Flag("deleted"));
        return Protect(emoji, room, group, null, null, "reaction", null, row.S("id"), 0, group == null ? null : row.N("seq"));
    }
    public string Edit(string text, JObject room, string group, JToken row, JArray files)
    {
        Require(row.Flag("mine") && !row.Flag("deleted") && row.Obj("sender").S("kid") == Kid && row.N("seq") > 0);
        return Protect(text, room, group, files, row["reply_seq"], "message", null, row.S("id"), checked(row.N("revision") + 1), row.N("seq"));
    }
    public string Reaction(JToken item, string post, JObject room, string? group)
    {
        var row = (JObject)item.DeepClone();
        row["id"] = post; row["revision"] = 0;
        var opened = ReadPart(row, room, group, false, true);
        Require(Reactions.Contains(opened.S("body")) && opened.Rows("files").Count == 0);
        return opened.S("body");
    }
    string Protect(string text, JObject room, string? group, JArray? files, JToken? reply, string kind, string? price, string post, int revision = 0, int? before = null)
    {
        var peers = before == null ? room.Rows("peers") : new JArray(room.Rows("peers").Where(x => x.N("start") <= before.Value)); var self = peers.Single(x => x.Flag("me") && x.S("kid") == Kid);
        files ??= new JArray();
        Require(files.Count <= 10 && text.Length <= 2000 && (kind == "offer" || files.Count > 0 || !string.IsNullOrWhiteSpace(text)));
        Require(peers.Count <= 256 && peers.Select(peer => peer.S("kid")).Distinct().Count() == peers.Count && room.N("waiting") == 0);
        Require(group != null || self.Flag("admin") == room.Flag("admin"));
        var header = new JObject
        {
            ["group"] = group ?? room.S("creator"),
            ["post"] = post,
            ["sender"] = Kid,
            ["creator"] = self.Flag("admin") && (group == null || kind != "reaction"),
            ["revision"] = revision,
            ["reply"] = group == null ? null : reply,
            ["action"] = kind == "reaction" ? "reaction" : "post",
            ["enc"] = "A256GCM",
            ["typ"] = Type,
            ["files"] = new JArray(files.Select(f => f.S("id")))
        };
        if (group == null) header["direct"] = new JObject { ["fan"] = room.S("fan"), ["kind"] = kind, ["reply"] = reply, ["price"] = price };
        var recipients = new JArray(); var key = RandomBytes(32); var iv = RandomBytes(12);
        foreach (var peer in peers)
        {
            Validate(peer); var eph = NewKey(); var wrapped = KeyWrap(true, Agreement(eph, ReadPoint(peer.S("enc"))), key);
            recipients.Add(JObject.FromObject(new { header = new { kid = peer.S("kid"), alg = Wrap, epk = Jwk(eph) }, encrypted_key = B64(wrapped) }));
        }
        var h = B64(Pack(header)); var data = Gcm(true, key, iv, h, Pack(new { body = text, files }));
        return Signed(new { @protected = h, recipients, iv = B64(iv), ciphertext = B64(data.Take(data.Length - 16).ToArray()), tag = B64(data.Skip(data.Length - 16).ToArray()) }, Type);
    }
    public string Open(JToken row, JObject room, string? group) => OpenMessage(row, room, group).S("body");
    public JObject OpenMessage(JToken row, JObject room, string? group)
    {
        var main = ReadPart(row, room, group, false);
        if (group == null && row["unlock"] is JObject unlock)
        {
            Require(main.Rows("files").Count == 0);
            if (room.Flag("admin") || unlock.Flag("unlocked"))
                main["files"] = ReadPart(row, room, null, true).Rows("files");
        }
        return main;
    }
    JObject ReadPart(JToken row, JObject room, string? group, bool attachment, bool reaction = false)
    {
        var sender = row.Obj("sender"); var id = sender.S("kid"); var admin = row.Flag("from_creator");
        Require(room.Rows("peers").Any(p => p.S("kid") == id && (reaction && group != null ? !admin : p.Flag("admin") == admin)));
        var box = Verify(row.S(attachment ? "file_seal" : "seal"), sender, Type);
        var h = Json(box.S("protected")); var recipients = box.Rows("recipients");
        var kids = recipients.Select(r => r.Obj("header").S("kid")).ToArray();
        Require(kids.Length <= 256 && kids.Contains(id) && kids.Distinct().Count() == kids.Length &&
            h.S("typ") == Type && h.S("enc") == "A256GCM" && h.S("post") == row.S("id") && h.S("sender") == id && h.Flag("creator") == admin &&
            h.S("action") == (reaction ? "reaction" : "post") && h.N("revision") == row.N("revision") && h.S("group") == (group ?? room.S("creator")));
        if (group == null)
        {
            var direct = h.Obj("direct"); var price = row.Obj("unlock").Obj("price");
            var kind = reaction ? "reaction" : attachment ? "files" : row["paid"] is JObject ? "paid" : row["unlock"] is JObject ? "offer" : "message";
            Require(h.S("reply") == "" && direct.S("fan") == room.S("fan") && direct.S("kind") == kind && direct.S("reply") == row.S("reply_to_id") &&
                direct.S("price") == (price.Count > 0 ? price.S("currency") + "-" + price.S("amount_minor") : ""));
        }
        else Require(h["direct"] == null && h.S("reply") == row.S("reply_seq"));
        var mine = recipients.Single(r => r.Obj("header").S("kid") == Kid); var a = mine.Obj("header");
        Require(a.S("alg") == Wrap && (a["epk"] != null ^ h["epk"] != null) && (h["epk"] == null || kids.Length == 1));
        var key = KeyWrap(false, Shared(a["epk"] as JObject ?? h.Obj("epk")), Raw(mine.S("encrypted_key")));
        var clear = Parse(Encoding.UTF8.GetString(Gcm(false, key, Raw(box.S("iv")), box.S("protected"), Arrays.Concatenate(Raw(box.S("ciphertext")), Raw(box.S("tag"))))));
        Require(clear.Rows("files").Select(x => x.S("id")).SequenceEqual(h.Rows("files").Values<string>()));
        Require(clear["body"]?.Type == JTokenType.String && clear.S("body").Length <= 2000 && clear["files"] is JArray attachments && attachments.Count <= 10);
        return clear;
    }
    static byte[] BackupKey(string pass, byte[] salt)
    {
        var kdf = new Pkcs5S2ParametersGenerator(new Sha512Digest());
        kdf.Init(Bytes(pass), Arrays.ConcatenateAll(Bytes(Password), new byte[] { 0 }, salt), 220000);
        return ((KeyParameter)kdf.GenerateDerivedParameters("AES", 256)).GetKey();
    }
    string Export(JObject head, byte[] wrapping)
    {
        var h = B64(Pack(head)); var key = RandomBytes(32); var iv = RandomBytes(12);
        var bytes = Gcm(true, key, iv, h, Bytes(Serialize()));
        return string.Join(".", h, B64(KeyWrap(true, wrapping, key)), B64(iv), B64(bytes.Take(bytes.Length - 16).ToArray()), B64(bytes.Skip(bytes.Length - 16).ToArray()));
    }
    static Identity Import(string[] parts, byte[] wrapping, string expected)
    {
        var key = KeyWrap(false, wrapping, Raw(parts[1]));
        return Load(Encoding.UTF8.GetString(Gcm(false, key, Raw(parts[2]), parts[0], Arrays.Concatenate(Raw(parts[3]), Raw(parts[4])))), expected);
    }
    public string Backup(string password)
    {
        Require(password.Length >= 14); var salt = RandomBytes(16);
        return Export(JObject.FromObject(new { typ = Type + ".backup", alg = Password, enc = "A256GCM", p2s = B64(salt), p2c = 220000 }), BackupKey(password, salt));
    }
    public static Identity Restore(string wire, string password, string expected)
    {
        var parts = wire.Trim().Split('.'); Require(wire.Length < 32000 && parts.Length == 5);
        var h = Json(parts[0]); Require(h.S("typ") == Type + ".backup" && h.S("alg") == Password && h.S("enc") == "A256GCM" && h.N("p2c") == 220000);
        return Import(parts, BackupKey(password, Raw(h.S("p2s"))), expected);
    }
    public static string PairCode(JObject target)
    {
        Validate(target); var bytes = Raw(target.S("kid"));
        return string.Join(" ", Enumerable.Range(0, 4).Select(i => BitConverter.ToString(bytes, i * 2, 2).Replace("-", "")));
    }
    public string Transfer(string owner, string request, JObject target)
    {
        Validate(target); var id = target.S("kid"); Require(id != Kid); var eph = NewKey();
        var h = JObject.FromObject(new { typ = Sync, alg = Wrap, enc = "A256GCM", kid = id, epk = Jwk(eph) });
        return Signed(new { owner, request, target = id, box = Export(h, Agreement(eph, ReadPoint(target.S("enc")))) }, Sync);
    }
    public Identity Receive(string wire, string owner, string request, JObject source)
    {
        Require(wire.Length <= 6400); var claim = Verify(wire, source, Sync);
        Require(claim.S("target") == Kid && claim.S("owner") == owner && claim.S("request") == request);
        var parts = claim.S("box").Split('.'); Require(parts.Length == 5); var h = Json(parts[0]);
        Require(h.S("kid") == Kid && h.S("typ") == Sync && h.S("alg") == Wrap && h.S("enc") == "A256GCM");
        return Import(parts, Shared(h.Obj("epk")), source.S("kid"));
    }
}
