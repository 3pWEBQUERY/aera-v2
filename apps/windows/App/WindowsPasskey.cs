using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Newtonsoft.Json.Linq;
using static Ovateo.Data;
using static Ovateo.SignInFlow;
namespace Ovateo;

// Version 1 structures from Microsoft's webauthn.h. Only the common prefix of the two results is read.
internal sealed class WindowsPasskey : IDisposable
{
    [StructLayout(LayoutKind.Sequential)] struct ListRef { public int Count; public IntPtr Pointer; }
    [StructLayout(LayoutKind.Sequential)] struct Credential { public int Version, Length; public IntPtr Id, Type; }
    [StructLayout(LayoutKind.Sequential)] struct RelyingParty { public int Version; public IntPtr Id, Name, Icon; }
    [StructLayout(LayoutKind.Sequential)] struct User { public int Version, Length; public IntPtr Id, Name, Icon, Display; }
    [StructLayout(LayoutKind.Sequential)] struct Algorithm { public int Version; public IntPtr Type; public int Id; }
    [StructLayout(LayoutKind.Sequential)] struct GetOptions { public int Version, Timeout; public ListRef Allowed, Extensions; public int Attachment, Verification, Flags; }
    [StructLayout(LayoutKind.Sequential)] struct CreateOptions { public int Version, Timeout; public ListRef Excluded, Extensions; public int Attachment, Resident, Verification, Attestation, Flags; }
    [StructLayout(LayoutKind.Sequential)]
    struct Assertion
    {
        public int Version, AuthSize; public IntPtr Auth;
        public int SignatureSize; public IntPtr Signature;
        public Credential Credential; public int UserSize; public IntPtr User;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Attestation
    {
        public int Version; public IntPtr Format;
        public int AuthSize; public IntPtr Auth;
        public int DataSize; public IntPtr Data;
        public int DecodeType; public IntPtr Decoded;
        public int ObjectSize; public IntPtr Object;
        public int IdSize; public IntPtr Id;
    }
    const string Library = "webauthn.dll";
    [DllImport(Library, ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern int WebAuthNAuthenticatorGetAssertion(IntPtr window, string rp, ref Credential client, ref GetOptions options, out IntPtr result);
    [DllImport(Library, ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern int WebAuthNAuthenticatorMakeCredential(IntPtr window, ref RelyingParty rp, ref User user, ref ListRef algorithms, ref Credential client, ref CreateOptions options, out IntPtr result);
    [DllImport(Library, ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern void WebAuthNFreeAssertion(IntPtr value);
    [DllImport(Library, ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern void WebAuthNFreeCredentialAttestation(IntPtr value);
    readonly List<IntPtr> pointers = new List<IntPtr>();
    IntPtr Allocate(int size) { var p = Marshal.AllocHGlobal(size); pointers.Add(p); return p; }
    IntPtr Text(string value) { var p = Marshal.StringToHGlobalUni(value); pointers.Add(p); return p; }
    IntPtr Bytes(byte[] value) { var p = Allocate(value.Length); Marshal.Copy(value, 0, p, value.Length); return p; }
    ListRef ArrayOf<T>(T[] values) where T : struct
    {
        if (values.Length == 0) return default;
        var size = Marshal.SizeOf<T>(); var ptr = Allocate(checked(size * values.Length));
        for (int i = 0; i < values.Length; i++) Marshal.StructureToPtr(values[i], IntPtr.Add(ptr, size * i), false);
        return new ListRef { Count = values.Length, Pointer = ptr };
    }
    static string ReadValue(IntPtr p, int count)
    {
        if (count < 1 || count > 1024 * 1024 || p == IntPtr.Zero) throw new InvalidDataException("Passkey-Antwort unvollständig.");
        var data = new byte[count]; Marshal.Copy(p, data, 0, count); return Encode(data);
    }
    public void Dispose() { foreach (var p in pointers) Marshal.FreeHGlobal(p); pointers.Clear(); }
    internal static JObject Run(IntPtr hwnd, JObject request, bool register)
    {
        using var native = new WindowsPasskey();
        try { return native.CredentialFor(hwnd, request, register); }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException)
        {
            throw new InvalidDataException("Auf diesem Windows-Gerät steht die Passkey-Funktion nicht zur Verfügung.");
        }
    }
    JObject CredentialFor(IntPtr window, JObject request, bool register)
    {
        var data = ClientData(request, register);
        var client = new Credential { Version = 1, Length = data.Length, Id = Bytes(data), Type = Text("SHA-256") };
        var options = request.Obj("public_key");
        var response = new JObject { ["clientDataJSON"] = Encode(data) };
        var type = Text("public-key");
        string id;
        if (register)
        {
            var person = options.Obj("user"); var identifier = Decode(person.S("id"));
            if (identifier.Length > 64) throw new InvalidDataException("Ungültige Benutzerkennung.");
            var user = new User { Version = 1, Length = identifier.Length, Id = Bytes(identifier), Name = Text(person.S("name")), Display = Text(person.FirstText("displayName", "name")) };
            var rp = new RelyingParty { Version = 1, Name = Text("Ovateo"), Id = Text(options.Obj("rp").S("id")) };
            var algorithms = ArrayOf(options.Rows("pubKeyCredParams").Where(x => x.S("type") == "public-key").Select(x => new Algorithm { Version = 1, Type = type, Id = x.N("alg") }).ToArray());
            if (algorithms.Count == 0) throw new InvalidDataException("Für dieses Gerät ist kein Passkey-Verfahren verfügbar.");
            var excluded = ArrayOf(options.Rows("excludeCredentials").Select(x =>
            {
                var bytes = Decode(x.S("id")); return new Credential { Version = 1, Length = bytes.Length, Id = Bytes(bytes), Type = type };
            }).ToArray());
            var config = new CreateOptions { Version = 1, Timeout = 120000, Excluded = excluded, Resident = 1, Verification = 1, Attestation = 1 };
            if (WebAuthNAuthenticatorMakeCredential(window, ref rp, ref user, ref algorithms, ref client, ref config, out var ptr) != 0 || ptr == IntPtr.Zero)
                throw new InvalidDataException("Das Erstellen des Passkeys wurde abgebrochen oder ist fehlgeschlagen.");
            try
            {
                var a = Marshal.PtrToStructure<Attestation>(ptr);
                id = ReadValue(a.Id, a.IdSize); response["attestationObject"] = ReadValue(a.Object, a.ObjectSize);
            }
            finally { WebAuthNFreeCredentialAttestation(ptr); }
        }
        else
        {
            var config = new GetOptions { Version = 1, Timeout = 120000, Verification = 1 };
            if (WebAuthNAuthenticatorGetAssertion(window, options.S("rpId"), ref client, ref config, out var ptr) != 0 || ptr == IntPtr.Zero)
                throw new InvalidDataException("Die Anmeldung wurde abgebrochen oder Windows hat keinen passenden Passkey gefunden.");
            try
            {
                var a = Marshal.PtrToStructure<Assertion>(ptr);
                id = ReadValue(a.Credential.Id, a.Credential.Length);
                response["authenticatorData"] = ReadValue(a.Auth, a.AuthSize); response["signature"] = ReadValue(a.Signature, a.SignatureSize);
                if (a.UserSize > 0) response["userHandle"] = ReadValue(a.User, a.UserSize);
            }
            finally { WebAuthNFreeAssertion(ptr); }
        }
        return JObject.FromObject(new { challenge_id = request.S("challenge_id"), credential = new { id, rawId = id, type = "public-key", clientExtensionResults = new { }, response } });
    }
}
