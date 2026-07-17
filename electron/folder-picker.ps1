Add-Type -AssemblyName System.Windows.Forms

$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = 'Selecionar pasta de musicas e videos'
$dialog.ShowNewFolderButton = $false

if ($dialog.PSObject.Properties.Name -contains 'UseDescriptionForTitle') {
  $dialog.UseDescriptionForTitle = $true
}

$result = $dialog.ShowDialog()

if ($result -eq [System.Windows.Forms.DialogResult]::OK -and -not [string]::IsNullOrWhiteSpace($dialog.SelectedPath)) {
  $encodedPath = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($dialog.SelectedPath))
  [Console]::WriteLine($encodedPath)
}
