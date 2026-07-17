param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('get', 'set')]
  [string]$Action,

  [double]$Value = 100
)

$source = @"
using System;
using System.Runtime.InteropServices;

namespace AudioEndpoint {
  [ComImport]
  [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  internal class MMDeviceEnumeratorComObject { }

  internal enum EDataFlow {
    eRender,
    eCapture,
    eAll,
    EDataFlow_enum_count
  }

  internal enum ERole {
    eConsole,
    eMultimedia,
    eCommunications,
    ERole_enum_count
  }

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IMMDeviceEnumerator {
    int NotImpl1();
    int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice device);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, IntPtr activationParams, out IAudioEndpointVolume endpointVolume);
  }

  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr notify);
    int UnregisterControlChangeNotify(IntPtr notify);
    int GetChannelCount(out uint channelCount);
    int SetMasterVolumeLevel(float levelDb, Guid eventContext);
    int SetMasterVolumeLevelScalar(float level, Guid eventContext);
    int GetMasterVolumeLevel(out float levelDb);
    int GetMasterVolumeLevelScalar(out float level);
    int SetChannelVolumeLevel(uint channelNumber, float levelDb, Guid eventContext);
    int SetChannelVolumeLevelScalar(uint channelNumber, float level, Guid eventContext);
    int GetChannelVolumeLevel(uint channelNumber, out float levelDb);
    int GetChannelVolumeLevelScalar(uint channelNumber, out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool isMuted, Guid eventContext);
    int GetMute(out bool isMuted);
    int GetVolumeStepInfo(out uint step, out uint stepCount);
    int VolumeStepUp(Guid eventContext);
    int VolumeStepDown(Guid eventContext);
    int QueryHardwareSupport(out uint hardwareSupportMask);
    int GetVolumeRange(out float volumeMindB, out float volumeMaxdB, out float volumeIncrementdB);
  }

  public static class VolumeController {
    private static IAudioEndpointVolume GetEndpointVolume() {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
      IMMDevice device;
      Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out device));

      var iid = typeof(IAudioEndpointVolume).GUID;
      IAudioEndpointVolume endpointVolume;
      Marshal.ThrowExceptionForHR(device.Activate(ref iid, 23, IntPtr.Zero, out endpointVolume));
      return endpointVolume;
    }

    public static float GetMasterVolumeScalar() {
      float level;
      Marshal.ThrowExceptionForHR(GetEndpointVolume().GetMasterVolumeLevelScalar(out level));
      return level;
    }

    public static void SetMasterVolumeScalar(float level) {
      Marshal.ThrowExceptionForHR(GetEndpointVolume().SetMasterVolumeLevelScalar(level, Guid.Empty));
    }
  }
}
"@

Add-Type -TypeDefinition $source -Language CSharp
if ($Action -eq 'get') {
  $currentLevel = [AudioEndpoint.VolumeController]::GetMasterVolumeScalar()
  [Console]::WriteLine([Math]::Round($currentLevel * 100))
  exit 0
}

$clampedLevel = [Math]::Max(0, [Math]::Min(100, $Value)) / 100
[AudioEndpoint.VolumeController]::SetMasterVolumeScalar([float]$clampedLevel)
[Console]::WriteLine([Math]::Round($clampedLevel * 100))
