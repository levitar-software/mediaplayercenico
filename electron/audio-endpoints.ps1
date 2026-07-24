$source = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace AudioEndpoints {
  internal enum EDataFlow { eRender, eCapture, eAll, EDataFlow_enum_count }

  [Flags]
  internal enum DeviceState : uint {
    Active = 0x00000001,
    Disabled = 0x00000002,
    NotPresent = 0x00000004,
    Unplugged = 0x00000008,
    All = Active | Disabled | NotPresent | Unplugged
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct PropertyKey {
    public Guid fmtid;
    public uint pid;
    public PropertyKey(Guid formatId, uint propertyId) { fmtid = formatId; pid = propertyId; }
  }

  [StructLayout(LayoutKind.Sequential)]
  internal struct PropVariant {
    public ushort vt;
    public ushort wReserved1;
    public ushort wReserved2;
    public ushort wReserved3;
    public IntPtr pointerValue;
  }

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  internal class MMDeviceEnumeratorComObject { }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(EDataFlow dataFlow, DeviceState stateMask, out IMMDeviceCollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow dataFlow, int role, out IMMDevice device);
    [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
    [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
    [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
  }

  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int Item(uint index, out IMMDevice device);
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, out IntPtr interfacePointer);
    [PreserveSig] int OpenPropertyStore(int stgmAccess, out IPropertyStore properties);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out DeviceState state);
  }

  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IPropertyStore {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int GetAt(uint index, out PropertyKey key);
    [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
    [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
    [PreserveSig] int Commit();
  }

  public sealed class EndpointInfo {
    public string id { get; set; }
    public string label { get; set; }
    public string state { get; set; }
  }

  public static class EndpointEnumerator {
    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PropVariant value);

    private static string GetFriendlyName(IMMDevice device) {
      try {
        IPropertyStore properties;
        Marshal.ThrowExceptionForHR(device.OpenPropertyStore(0, out properties));
        var key = new PropertyKey(new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 14);
        PropVariant value;
        Marshal.ThrowExceptionForHR(properties.GetValue(ref key, out value));
        try {
          return value.vt == 31 && value.pointerValue != IntPtr.Zero
            ? Marshal.PtrToStringUni(value.pointerValue)
            : string.Empty;
        } finally {
          PropVariantClear(ref value);
        }
      } catch {
        return string.Empty;
      }
    }

    public static List<EndpointInfo> ListCaptureEndpoints() {
      var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
      IMMDeviceCollection devices;
      Marshal.ThrowExceptionForHR(enumerator.EnumAudioEndpoints(EDataFlow.eCapture, DeviceState.All, out devices));
      uint count;
      Marshal.ThrowExceptionForHR(devices.GetCount(out count));
      var result = new List<EndpointInfo>();

      for (uint index = 0; index < count; index++) {
        try {
          IMMDevice device;
          Marshal.ThrowExceptionForHR(devices.Item(index, out device));
          string id;
          DeviceState state;
          Marshal.ThrowExceptionForHR(device.GetId(out id));
          Marshal.ThrowExceptionForHR(device.GetState(out state));
          result.Add(new EndpointInfo { id = id, label = GetFriendlyName(device), state = StateName(state) });
        } catch {
          // An endpoint may disappear while Windows is updating the list.
        }
      }

      return result;
    }

    private static string StateName(DeviceState state) {
      if ((state & DeviceState.Active) != 0) return "active";
      if ((state & DeviceState.Disabled) != 0) return "disabled";
      if ((state & DeviceState.Unplugged) != 0) return "unplugged";
      return "notPresent";
    }
  }
}
"@

Add-Type -TypeDefinition $source -Language CSharp
[AudioEndpoints.EndpointEnumerator]::ListCaptureEndpoints() | ConvertTo-Json -Compress
