@echo off
rem The channel to the guest: evidence is read past the screen (qemu-ga over a virtual serial port).
pnputil /add-driver C:\ProgramData\proba\vioserial\*.inf /install > C:\ProgramData\proba\pierwszy.log 2>&1
msiexec /i C:\ProgramData\proba\qemu-ga-x86_64.msi /qn /l*v C:\ProgramData\proba\ga.log
