#!/usr/bin/env bash
# The installation disc of Windows 11 (Polish) out of Microsoft's own ESD file, checked against the sum in Microsoft's catalogue.
# Usage: zbuduj-iso.sh <work folder> <result.iso>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); w=${1:?}; out=${2:?}
mkdir -p "$w"; cd "$w"
curl -fsSL -o p.cab 'https://go.microsoft.com/fwlink/?LinkId=2156292'
cabextract -q p.cab
python3 -I - >adres.txt <<'P'
import re
x = open('products.xml', encoding='utf-8-sig').read()
f = next(f for f in re.findall(r'<File id=.*?</File>', x, re.S) if 'CLIENTCONSUMER_RET_x64FRE_pl-pl' in f)
print(re.search('<FilePath>(.*?)<', f).group(1), re.search('<Sha1>(.*?)<', f).group(1))
P
read -r url sum <adres.txt
echo "$url"
aria2c -q -x 12 -s 12 -k 8M --max-tries=8 -o w.esd "$url" & a=$!
aria2c -q -x 8 -s 8 -k 4M --max-tries=8 -o virtio.iso https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso & b=$!
wait $a; date; wait $b; date
echo "$sum  w.esd" | sha1sum -c
wiminfo w.esd | grep -E '^(Index|Name)'
mkdir -p t v
wimapply w.esd 1 t
wimexport w.esd 2 t/sources/boot.wim --compress=LZX --chunk-size=32K
wimexport w.esd 3 t/sources/boot.wim --compress=LZX --chunk-size=32K --boot
mv w.esd t/sources/install.esd
mount -o loop,ro virtio.iso v
mkdir -p t/proba
cp -r v/vioserial/w11/amd64 t/proba/vioserial
cp v/guest-agent/qemu-ga-x86_64.msi t/proba/
umount v
# The answers of the installation: Polish, the account Test, the consent window left as Windows sets it.
cat >t/autounattend.xml <<'X'
<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="windowsPE">
    <component name="Microsoft-Windows-International-Core-WinPE" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <SetupUILanguage><UILanguage>pl-PL</UILanguage></SetupUILanguage>
      <InputLocale>0415:00000415</InputLocale><SystemLocale>pl-PL</SystemLocale><UILanguage>pl-PL</UILanguage><UserLocale>pl-PL</UserLocale>
    </component>
    <component name="Microsoft-Windows-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <DiskConfiguration>
        <WillShowUI>OnError</WillShowUI>
        <Disk wcm:action="add">
          <CreatePartitions>
            <CreatePartition wcm:action="add"><Order>1</Order><Type>EFI</Type><Size>260</Size></CreatePartition>
            <CreatePartition wcm:action="add"><Order>2</Order><Type>MSR</Type><Size>16</Size></CreatePartition>
            <CreatePartition wcm:action="add"><Order>3</Order><Type>Primary</Type><Extend>true</Extend></CreatePartition>
          </CreatePartitions>
          <ModifyPartitions>
            <ModifyPartition wcm:action="add"><Order>1</Order><PartitionID>1</PartitionID><Format>FAT32</Format><Label>System</Label></ModifyPartition>
            <ModifyPartition wcm:action="add"><Order>2</Order><PartitionID>2</PartitionID></ModifyPartition>
            <ModifyPartition wcm:action="add"><Order>3</Order><PartitionID>3</PartitionID><Format>NTFS</Format><Label>Windows</Label><Letter>C</Letter></ModifyPartition>
          </ModifyPartitions>
          <DiskID>0</DiskID><WillWipeDisk>true</WillWipeDisk>
        </Disk>
      </DiskConfiguration>
      <ImageInstall><OSImage>
        <InstallFrom><MetaData wcm:action="add"><Key>/IMAGE/NAME</Key><Value>Windows 11 Pro</Value></MetaData></InstallFrom>
        <InstallTo><DiskID>0</DiskID><PartitionID>3</PartitionID></InstallTo>
      </OSImage></ImageInstall>
      <RunSynchronous>
        <RunSynchronousCommand wcm:action="add"><Order>1</Order><Path>reg add HKLM\SYSTEM\Setup\LabConfig /v BypassTPMCheck /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>
        <RunSynchronousCommand wcm:action="add"><Order>2</Order><Path>reg add HKLM\SYSTEM\Setup\LabConfig /v BypassSecureBootCheck /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>
        <RunSynchronousCommand wcm:action="add"><Order>3</Order><Path>reg add HKLM\SYSTEM\Setup\LabConfig /v BypassCPUCheck /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>
      </RunSynchronous>
      <UserData>
        <ProductKey><Key>VK7JG-NPHTM-C97JM-9MPGT-3V66T</Key><WillShowUI>OnError</WillShowUI></ProductKey>
        <AcceptEula>true</AcceptEula><FullName>Test</FullName>
      </UserData>
    </component>
  </settings>
  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>PC-TEST</ComputerName><TimeZone>Central European Standard Time</TimeZone>
    </component>
    <component name="Microsoft-Windows-Deployment" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <RunSynchronous>
        <RunSynchronousCommand wcm:action="add"><Order>1</Order><Path>reg add HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\OOBE /v BypassNRO /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>
        <RunSynchronousCommand wcm:action="add"><Order>2</Order><Path>cmd /c for %i in (D E F G) do if exist %i:\proba\pierwszy.cmd xcopy /e /i /y /q %i:\proba C:\ProgramData\proba</Path></RunSynchronousCommand>
      </RunSynchronous>
    </component>
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>0415:00000415</InputLocale><SystemLocale>pl-PL</SystemLocale><UILanguage>pl-PL</UILanguage><UserLocale>pl-PL</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <AutoLogon><Enabled>true</Enabled><Username>Test</Username><LogonCount>9999</LogonCount><Password><Value>test1234</Value><PlainText>true</PlainText></Password></AutoLogon>
      <FirstLogonCommands><SynchronousCommand wcm:action="add"><Order>1</Order><CommandLine>cmd /c C:\ProgramData\proba\pierwszy.cmd</CommandLine></SynchronousCommand></FirstLogonCommands>
      <OOBE><HideEULAPage>true</HideEULAPage><HideOEMRegistrationScreen>true</HideOEMRegistrationScreen><HideOnlineAccountScreens>true</HideOnlineAccountScreens><HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE><ProtectYourPC>3</ProtectYourPC></OOBE>
      <UserAccounts><LocalAccounts><LocalAccount wcm:action="add"><Password><Value>test1234</Value><PlainText>true</PlainText></Password><DisplayName>Test</DisplayName><Group>Administrators</Group><Name>Test</Name></LocalAccount></LocalAccounts></UserAccounts>
    </component>
  </settings>
</unattend>
X
cp "$here/iso/pierwszy.cmd" t/proba/
ls -la t t/sources | head -60
ls -R t/proba
genisoimage -quiet -o "$out" -b boot/etfsboot.com -no-emul-boot -boot-load-size 8 -iso-level 4 -J -l -D -N -joliet-long \
  -relaxed-filenames -V WIN11 -udf -eltorito-alt-boot -eltorito-boot efi/microsoft/boot/efisys_noprompt.bin -no-emul-boot \
  -allow-limited-size t
ls -la "$out"
rm -rf "${w:?}/t" "${w:?}/virtio.iso"
