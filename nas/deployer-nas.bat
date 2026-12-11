@echo off
setlocal
rem ------------------------------------------------------------------
rem  Titi-Sti - envoi d'une nouvelle version sur le NAS
rem  Copie le CODE uniquement (server.js, public, docker-compose.yml).
rem  Ne touche JAMAIS a data (la base reelle). reglages.txt n'est copie que la premiere fois.
rem  Prerequis : dossier \\NAS\sentinel ouvert dans l'Explorateur avec le compte "sentinel".
rem ------------------------------------------------------------------
set NAS=
if not "%~1"=="" set NAS=%~1
if "%NAS%"=="" if exist "%~dp0chemin-nas.txt" set /p NAS=<"%~dp0chemin-nas.txt"
if "%NAS%"=="" (
  echo Chemin du dossier Titi-Sti sur le NAS, par exemple \\192.168.0.159\sentinel\titi-sti
  set /p NAS=Chemin : 
)
if "%NAS:~-1%"=="\" set NAS=%NAS:~0,-1%

rem Garde-fou : la cible doit etre le dossier "titi-sti"
for %%I in ("%NAS%") do set DOSSIER=%%~nxI
if /i not "%DOSSIER%"=="titi-sti" (
  echo [ERREUR] Le chemin doit se terminer par \titi-sti ^(recu : %NAS%^)
  echo Exemple : \\192.168.0.159\sentinel\titi-sti
  if exist "%~dp0chemin-nas.txt" del "%~dp0chemin-nas.txt"
  pause
  exit /b 1
)
if not exist "%NAS%\" (
  echo [ERREUR] Dossier introuvable : %NAS%
  echo Cree d'abord le dossier titi-sti dans sentinel ^(File Station^), ouvre \\192.168.0.159\sentinel
  echo dans l'Explorateur avec le compte sentinel, puis relance ce fichier.
  if exist "%~dp0chemin-nas.txt" del "%~dp0chemin-nas.txt"
  pause
  exit /b 1
)

>"%~dp0chemin-nas.txt" echo %NAS%
cd /d "%~dp0"
echo Envoi vers %NAS% ...
robocopy "public" "%NAS%\public" /MIR /NJH /NJS /NP
robocopy "." "%NAS%" server.js docker-compose.yml /NJH /NJS /NP
if not exist "%NAS%\reglages.txt" (
  copy /y "reglages.txt" "%NAS%\reglages.txt" >nul
  echo reglages.txt copie ^(premiere installation^).
)
if not exist "%NAS%\data" mkdir "%NAS%\data"

echo.
echo Termine.
echo - Changement de l'appli seulement : rien d'autre a faire, le bandeau "Nouvelle mise a jour" apparaitra.
echo - Dans le doute : Container Manager ^> Projet ^> titi-sti ^> Action ^> Arreter, puis Demarrer.
pause
