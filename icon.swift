import AppKit
let image = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1024,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:image)
NSColor(red:0.09,green:0.12,blue:0.17,alpha:1).setFill()
NSBezierPath(roundedRect:NSRect(x:60,y:60,width:904,height:904),xRadius:210,yRadius:210).fill()
let mark=NSBezierPath()
mark.move(to:NSPoint(x:245,y:675))
mark.line(to:NSPoint(x:377,y:345))
mark.line(to:NSPoint(x:512,y:625))
mark.line(to:NSPoint(x:647,y:345))
mark.line(to:NSPoint(x:779,y:675))
mark.lineJoinStyle = .round
mark.lineCapStyle = .round
mark.lineWidth=97
NSColor(red:0.43,green:0.88,blue:0.75,alpha:1).setStroke()
mark.stroke()
try image.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"src-tauri/icons/icon.png"))
