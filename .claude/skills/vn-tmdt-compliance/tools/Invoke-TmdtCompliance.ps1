<#
.SYNOPSIS
PowerShell wrapper for VN TMDT Compliance tools.
#>
[CmdletBinding()]
param(
    [ValidateSet('Validate', 'AuditSite', 'BuildDossier')]
    [string]$Action = 'Validate',
    [string]$ProfilePath = '',
    [string]$TargetUrl = ''
)

$ErrorActionPreference = 'Stop'
$ToolsDir = $PSScriptRoot

switch ($Action) {
    'Validate' {
        if (-not $ProfilePath) { throw "Provide -ProfilePath to tmdt-profile.json." }
        $scriptPath = Join-Path $ToolsDir 'tmdt_profile_validator.py'
        python $scriptPath $ProfilePath
    }
    'AuditSite' {
        if (-not $TargetUrl) { throw "Provide -TargetUrl (e.g. https://example.vn)." }
        $scriptPath = Join-Path $ToolsDir 'audit-live-site.cjs'
        node $scriptPath $TargetUrl
    }
    'BuildDossier' {
        if (-not $ProfilePath) { throw "Provide -ProfilePath to tmdt-profile.json." }
        $scriptPath = Join-Path $ToolsDir 'build-dossier-pdfs.cjs'
        node $scriptPath $ProfilePath
    }
}
