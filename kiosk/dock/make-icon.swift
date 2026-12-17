// Makes the Dock app's icon: the glowing cat `ember` on a dark rounded square, 1024 x 1024.
//
//   swift kiosk/dock/make-icon.swift character-lab/captures/ember/turnaround.png kiosk/dock/icon-1024.png
//
// The cat is the "lights off, front" tile of the turnaround capture (left column, third row of
// tiles). The shape follows the macOS icon grid: an 824 x 824 rounded square centred on the
// 1024 canvas, with a soft shadow. kiosk/dock/make-icon.sh turns the PNG into the .icns.

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else {
    FileHandle.standardError.write("usage: swift make-icon.swift <turnaround.png> <out.png>\n".data(using: .utf8)!)
    exit(2)
}

guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
      let turnaround = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    FileHandle.standardError.write("cannot read \(args[1])\n".data(using: .utf8)!)
    exit(1)
}
guard turnaround.width == 960, turnaround.height == 1768 else {
    FileHandle.standardError.write("expected the 960 x 1768 turnaround, got \(turnaround.width) x \(turnaround.height)\n".data(using: .utf8)!)
    exit(1)
}

// The cat in the "lights off, front" tile (pixels, top-left origin): ears to paws and tail,
// leaving out the floor line and the box edges of the tile.
let catCrop = CGRect(x: 80, y: 1036, width: 190, height: 254)
guard let cat = turnaround.cropping(to: catCrop) else { exit(1) }

let size = 1024
let space = CGColorSpace(name: CGColorSpace.sRGB)!
guard let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                          space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { exit(1) }
ctx.interpolationQuality = .high

func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: space, components: [r / 255, g / 255, b / 255, a])!
}

// Core Graphics puts the origin at the bottom left.
let square = CGRect(x: 100, y: 100, width: 824, height: 824)
let shape = CGPath(roundedRect: square, cornerWidth: 185, cornerHeight: 185, transform: nil)

// Shadow under the square.
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: rgb(0, 0, 0, 0.5))
ctx.addPath(shape)
ctx.setFillColor(rgb(4, 7, 9))
ctx.fillPath()
ctx.restoreGState()

// Inside the square: a dark night, a little lighter at the top, and a faint teal glow behind the cat.
ctx.saveGState()
ctx.addPath(shape)
ctx.clip()
let night = CGGradient(colorsSpace: space, colors: [rgb(16, 26, 31), rgb(3, 6, 8)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(night, start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
let glow = CGGradient(colorsSpace: space, colors: [rgb(60, 190, 200, 0.22), rgb(60, 190, 200, 0)] as CFArray, locations: [0, 1])!
ctx.drawRadialGradient(glow, startCenter: CGPoint(x: 512, y: 470), startRadius: 0, endCenter: CGPoint(x: 512, y: 470), endRadius: 420, options: [])

// The cat, scaled up to fill most of the square, its tile background faded out at the edges
// and laid on with "lighten" so only its glow and colours show.
let catHeight: CGFloat = 740
let catWidth = catHeight * catCrop.width / catCrop.height
let catRect = CGRect(x: 512 - catWidth / 2 + 6, y: 512 - catHeight / 2 - 8, width: catWidth, height: catHeight)

let maskW = Int(catRect.width), maskH = Int(catRect.height)
let gray = CGColorSpaceCreateDeviceGray()
guard let maskCtx = CGContext(data: nil, width: maskW, height: maskH, bitsPerComponent: 8, bytesPerRow: 0,
                              space: gray, bitmapInfo: CGImageAlphaInfo.none.rawValue) else { exit(1) }
maskCtx.setFillColor(CGColor(gray: 0, alpha: 1))
maskCtx.fill(CGRect(x: 0, y: 0, width: maskW, height: maskH))
let fade = CGGradient(colorsSpace: gray, colors: [CGColor(gray: 1, alpha: 1), CGColor(gray: 1, alpha: 1), CGColor(gray: 0, alpha: 1)] as CFArray,
                      locations: [0, 0.72, 1])!
// An ellipse: a circle in a squashed coordinate space.
maskCtx.saveGState()
maskCtx.scaleBy(x: 1, y: CGFloat(maskH) / CGFloat(maskW))
maskCtx.drawRadialGradient(fade, startCenter: CGPoint(x: CGFloat(maskW) / 2, y: CGFloat(maskW) / 2), startRadius: 0,
                           endCenter: CGPoint(x: CGFloat(maskW) / 2, y: CGFloat(maskW) / 2), endRadius: CGFloat(maskW) * 0.62, options: [])
maskCtx.restoreGState()
let mask = maskCtx.makeImage()!

ctx.saveGState()
ctx.clip(to: catRect, mask: mask)
ctx.setBlendMode(.lighten)
ctx.draw(cat, in: catRect)
ctx.restoreGState()

// A hairline rim so the dark square stands out on a dark Dock.
ctx.addPath(CGPath(roundedRect: square.insetBy(dx: 1.5, dy: 1.5), cornerWidth: 184, cornerHeight: 184, transform: nil))
ctx.setStrokeColor(rgb(140, 220, 225, 0.16))
ctx.setLineWidth(3)
ctx.strokePath()
ctx.restoreGState()

guard let icon = ctx.makeImage(),
      let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(1) }
CGImageDestinationAddImage(dest, icon, nil)
guard CGImageDestinationFinalize(dest) else { exit(1) }
print("wrote \(args[2]) (\(size) x \(size))")
