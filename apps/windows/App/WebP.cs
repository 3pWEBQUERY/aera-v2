using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Ovateo;

// Ovateo serves WebP even on Windows installations without the WIC extension.
internal sealed class WebP
{
    static readonly Lazy<WebP> codec = new Lazy<WebP>(() => new WebP());
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi, ExactSpelling = true)]
    static extern IntPtr GetProcAddress(IntPtr module, string name);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int GetInfo(byte[] data, UIntPtr length, out int width, out int height);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate IntPtr ReadBGRA(byte[] data, UIntPtr length, [Out] byte[] pixels, UIntPtr size, int stride);
    readonly GetInfo info;
    readonly ReadBGRA read;
    WebP()
    {
        var arch = RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant();
        using var source = Data.Resource("webp-" + arch + ".dll");
        using var sha = SHA256.Create();
        var hash = sha.ComputeHash(source); source.Position = 0;
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ovateo", "Windows", "Codecs");
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, "webp-" + BitConverter.ToString(hash).Replace("-", "") + ".dll");
        if (!File.Exists(path))
        {
            var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) source.CopyTo(output);
                File.Move(temp, path);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        // Keep the verified file locked between verification and loading. Resolve dependencies only from System32.
        using var local = File.OpenRead(path);
        if (!sha.ComputeHash(local).SequenceEqual(hash)) throw new InvalidDataException();
        var module = LoadLibraryEx(path, IntPtr.Zero, 0x800);
        if (module == IntPtr.Zero) throw new InvalidDataException();
        info = Marshal.GetDelegateForFunctionPointer<GetInfo>(GetProcAddress(module, "WebPGetInfo"));
        read = Marshal.GetDelegateForFunctionPointer<ReadBGRA>(GetProcAddress(module, "WebPDecodeBGRAInto"));
    }
    internal static bool Matches(byte[] bytes) => bytes.Length >= 12 && BitConverter.ToUInt32(bytes, 0) == 0x46464952 && BitConverter.ToUInt32(bytes, 8) == 0x50424557;
    internal static BitmapSource Decode(byte[] data, int height)
    {
        var c = codec.Value; var length = (UIntPtr)(uint)data.Length;
        if (c.info(data, length, out var w, out var h) != 1 || w < 1 || h < 1 || (long)w * h > 16000000) throw new InvalidDataException();
        var pixels = new byte[checked(w * h * 4)];
        if (c.read(data, length, pixels, (UIntPtr)(uint)pixels.Length, 4 * w) == IntPtr.Zero) throw new InvalidDataException();
        BitmapSource src = BitmapSource.Create(w, h, 96, 96, PixelFormats.Bgra32, null, pixels, 4 * w);
        var ratio = Math.Min(1.0, Math.Min(1920.0 / w, height * 3.0 / h));
        if (ratio < 1) src = new TransformedBitmap(src, new ScaleTransform(ratio, ratio));
        src.Freeze(); return src;
    }
}
