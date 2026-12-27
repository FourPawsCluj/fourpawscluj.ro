// Cuts the subject out of a photo with Apple's Vision (local): swift cut.swift in.png out.png
import Foundation; import Vision; import CoreImage; import AppKit
let a = CommandLine.arguments
let img = CIImage(contentsOf: URL(fileURLWithPath: a[1]))!
let h = VNImageRequestHandler(ciImage: img); let r = VNGenerateForegroundInstanceMaskRequest()
try h.perform([r]); let o = r.results!.first!
let buf = try o.generateMaskedImage(ofInstances: o.allInstances, from: h, croppedToInstancesExtent: true)
let out = CIImage(cvPixelBuffer: buf)
try CIContext().writePNGRepresentation(of: out, to: URL(fileURLWithPath: a[2]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
print(a[2], out.extent.size)
