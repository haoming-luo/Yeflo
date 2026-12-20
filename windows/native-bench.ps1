# Windows.Data.Pdf raster baseline. No native output is substituted into the reader.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
$method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await($op,[Type]$t) {
  $method.MakeGenericMethod($t).Invoke($null,@($op)).GetAwaiter().GetResult()
}
$file=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path 'dist/benchmark.pdf').Path)) ([Windows.Storage.StorageFile])
$doc=Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
foreach($width in 340,1224) {
  $times=foreach($n in 0..10){
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $page=$doc.GetPage($n)
    $stream=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $options=[Windows.Data.Pdf.PdfPageRenderOptions]::new()
    $options.DestinationWidth=$width
    $task=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and !$_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
    $clock.Restart()
    $op=$page.RenderToStreamAsync($stream,$options)
    $null=$task.Invoke($null,@($op)).GetAwaiter().GetResult()
    if(!$stream.Size){ throw 'empty native image' }
    $clock.Stop()
    $stream.Dispose();$page.Dispose()
    $clock.Elapsed.TotalMilliseconds
  }
  $sorted=$times[1..10]|Sort-Object
  Write-Host "benchmark Windows.Data.Pdf width=$width first=$($times[0]) median=$(($sorted[4]+$sorted[5])/2) ms including PNG encoding"
}
