using System;
using System.IO;
using System.Windows;
using System.Windows.Markup;
using System.Reflection;
using System.Net;
using System.Text;
using System.Security.Cryptography;
using System.Threading;

namespace Ovateo;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        // Keep the portable build self-contained, including the two .NET libraries.
        AppDomain.CurrentDomain.AssemblyResolve += (_, a) =>
        {
            var name = new AssemblyName(a.Name).Name;
            if (name != "Newtonsoft.Json" && name != "BouncyCastle.Cryptography") return null;
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name + ".dll");
            using var bytes = new MemoryStream();
            stream!.CopyTo(bytes);
            return Assembly.Load(bytes.ToArray());
        };
        try { return Launch(args); }
        catch (Exception ex) { MessageBox.Show(ex.GetBaseException().Message, "Ovateo", MessageBoxButton.OK, MessageBoxImage.Error); return 1; }
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static int Launch(string[] args)
    {
        if (args.Length == 2 && args[0] == "--auth") return AuthorizationReturn.Forward(args[1]);
        if (args.Length > 1 || (args.Length == 1 && args[0] != "--quick")) return 2;
        using var single = new Mutex(true, @"Local\Ovateo.Windows.Desktop", out var first);
        if (!first) { Shell.Signal(args.Length == 1); return 0; }
        ServicePointManager.DefaultConnectionLimit = 10;
        ServicePointManager.SecurityProtocol = SecurityProtocolType.SystemDefault;
        var app = new Application();
        using var styles = Data.Resource("Styles.xaml");
        app.Resources = (ResourceDictionary)XamlReader.Load(styles);
        return app.Run(new Shell(args.Length == 1));
    }
}

internal static class Vault
{
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ovateo", "Windows");
    private static string FilePath(string name) => Path.Combine(Folder, name + ".dat");
    public static string? Load(string name)
    {
        try
        {
            if (!File.Exists(FilePath(name))) return null;
            return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(FilePath(name)), Encoding.UTF8.GetBytes(name), DataProtectionScope.CurrentUser));
        }
        catch (CryptographicException) { return null; }
        catch (IOException) { return null; }
    }
    public static void Save(string name, string? value)
    {
        var path = FilePath(name);
        if (value == null) { if (File.Exists(path)) File.Delete(path); return; }
        Directory.CreateDirectory(Folder);
        var encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(value), Encoding.UTF8.GetBytes(name), DataProtectionScope.CurrentUser);
        var temp = path + ".new";
        File.WriteAllBytes(temp, encrypted);
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }
}
