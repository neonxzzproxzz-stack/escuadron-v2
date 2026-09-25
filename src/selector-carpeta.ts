/**
 * El selector de carpetas de Windows, el moderno (el de las apps de hoy, no el
 * arbol de antes), para la ventana de Edge en modo app.
 *
 * Depende del envoltorio, y por eso no lo usa la ventana: lo llama
 * `app.ts`, y el servidor solo sabe que hay una funcion que devuelve una ruta o
 * null. En Electron se cambia por `dialog.showOpenDialog` y no cambia nada mas.
 *
 * Windows PowerShell 5.1 (el que trae Windows) solo tiene el
 * `FolderBrowserDialog` de arbol, el de hace veinte anos; el moderno es
 * `IFileOpenDialog` con `FOS_PICKFOLDERS`, y se llega a el compilando este
 * puente en C# con `Add-Type`. [medido, 24-09-2026] Arrancar PowerShell y
 * compilarlo tarda 1,8 s en este equipo: no se guarda un .dll compilado.
 *
 * Nada de lo que llega de fuera va dentro del guion: el C# y la carpeta de
 * partida viajan en variables de entorno, y el guion en `-EncodedCommand`.
 * Sin comillas que escapar no hay nada que inyectar.
 */

import { spawn } from "node:child_process";

import { entornoSinClaves } from "./caja.js";

const PUENTE = `using System;
using System.Runtime.InteropServices;

public static class SelectorDeCarpeta
{
    [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
    private class FileOpenDialogRCW { }

    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileOpenDialog
    {
        [PreserveSig] int Show(IntPtr parent);
        void SetFileTypes();
        void SetFileTypeIndex();
        void GetFileTypeIndex();
        void Advise();
        void Unadvise();
        void SetOptions(uint fos);
        void GetOptions(out uint fos);
        void SetDefaultFolder(IShellItem psi);
        void SetFolder(IShellItem psi);
        void GetFolder();
        void GetCurrentSelection();
        void SetFileName();
        void GetFileName();
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
        void SetFileNameLabel();
        void GetResult(out IShellItem item);
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem
    {
        void BindToHandler();
        void GetParent();
        void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    private static extern void SHCreateItemFromParsingName(string path, IntPtr bc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItem item);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    private const uint FOS_PICKFOLDERS = 0x20, FOS_FORCEFILESYSTEM = 0x40, FOS_PATHMUSTEXIST = 0x800;
    private const uint SIGDN_FILESYSPATH = 0x80058000;

    /// La carpeta elegida, o null si se cancela.
    public static string Elegir(string inicial, string titulo)
    {
        var dialogo = (IFileOpenDialog)new FileOpenDialogRCW();
        dialogo.SetOptions(FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
        dialogo.SetTitle(titulo);
        dialogo.SetOkButtonLabel("Elegir carpeta");
        if (!string.IsNullOrEmpty(inicial))
        {
            try
            {
                IShellItem carpeta;
                SHCreateItemFromParsingName(inicial, IntPtr.Zero, typeof(IShellItem).GUID, out carpeta);
                dialogo.SetFolder(carpeta);
            }
            catch (Exception) { }
        }
        // Colgado de la ventana que tiene el foco (la de escuadron, que acaba de
        // pedirlo): asi sale delante y no escondido detras.
        if (dialogo.Show(GetForegroundWindow()) != 0) return null;
        IShellItem resultado;
        dialogo.GetResult(out resultado);
        string ruta;
        resultado.GetDisplayName(SIGDN_FILESYSPATH, out ruta);
        return ruta;
    }
}`;

const GUION = [
  "$ErrorActionPreference = 'Stop'",
  // Sin esto sale en la pagina de codigos de la consola y una ñ llega rota.
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "Add-Type -TypeDefinition $env:ESCUADRON_PUENTE_SELECTOR",
  "$ruta = [SelectorDeCarpeta]::Elegir($env:ESCUADRON_CARPETA_INICIAL, 'Carpeta de trabajo de escuadron')",
  "if ($ruta) { [Console]::Out.Write($ruta) }",
].join("\n");

/** La carpeta que elija la persona, o null si cancela. */
export function elegirCarpetaEnWindows(actual: string): Promise<string | null> {
  return new Promise((listo, fallo) => {
    const hijo = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(GUION, "utf16le").toString("base64")],
      {
        env: { ...entornoSinClaves(), ESCUADRON_PUENTE_SELECTOR: PUENTE, ESCUADRON_CARPETA_INICIAL: actual },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let salida = "";
    let errores = "";
    hijo.stdout.setEncoding("utf8").on("data", (trozo: string) => (salida += trozo));
    hijo.stderr.setEncoding("utf8").on("data", (trozo: string) => (errores += trozo));
    hijo.on("error", fallo);
    hijo.on("close", (codigo) => {
      if (codigo !== 0) {
        fallo(new Error(`el selector de carpetas fallo (codigo ${codigo}): ${errores.trim().slice(0, 300)}`));
        return;
      }
      listo(salida.trim() || null);
    });
  });
}
