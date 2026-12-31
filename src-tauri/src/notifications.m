#import <Cocoa/Cocoa.h>
#import <UserNotifications/UserNotifications.h>

extern void workbench_notification(const char *threadID);

@interface WBNotifications : NSObject <UNUserNotificationCenterDelegate>
@end
@implementation WBNotifications
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))complete {
    complete(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
 didReceiveNotificationResponse:(UNNotificationResponse *)response
          withCompletionHandler:(void (^)(void))complete {
    if ([response.actionIdentifier isEqual:UNNotificationDefaultActionIdentifier]) {
        NSString *threadID = response.notification.request.identifier;
        dispatch_async(dispatch_get_main_queue(), ^{
            [NSApp activateIgnoringOtherApps:YES];
            workbench_notification(threadID.UTF8String);
        });
    }
    complete();
}
@end

static WBNotifications *delegate;
void wb_install_notifications(void) {
    @autoreleasepool {
        if (![NSBundle.mainBundle.bundlePath.pathExtension isEqual:@"app"]) return;
        delegate = [WBNotifications new];
        UNUserNotificationCenter.currentNotificationCenter.delegate = delegate;
    }
}

void wb_notify(const char *identifier, const char *folder) {
    @autoreleasepool {
        if (!delegate) return;
        UNMutableNotificationContent *content = [UNMutableNotificationContent new];
        content.title = @"Codex 작업 완료";
        content.body = [NSString stringWithUTF8String:folder];
        UNNotificationRequest *request = [UNNotificationRequest
            requestWithIdentifier:[NSString stringWithUTF8String:identifier] content:content trigger:nil];
        UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
        [center requestAuthorizationWithOptions:UNAuthorizationOptionAlert
            completionHandler:^(BOOL granted, NSError *error) {
                if (error || !granted) {
                    workbench_notification(NULL);
                    return;
                }
                [center addNotificationRequest:request withCompletionHandler:^(NSError *error) {
                    if (error) workbench_notification(NULL);
                }];
            }];
    }
}

// Keep outstanding questions visible across Spaces without taking keyboard focus.
@interface WBWaiting : NSObject
@property(strong) NSPanel *panel;
@end
@implementation WBWaiting
- (void)visibility:(NSNotification *)note {
    if (NSApp.isActive) [self.panel orderOut:nil];
    else [self.panel orderFrontRegardless];
}
- (void)open:(NSButton *)sender {
    [NSApp activateIgnoringOtherApps:YES];
    workbench_notification(sender.identifier.UTF8String);
}
- (void)show:(NSArray *)items {
    [self.panel orderOut:nil];
    self.panel = nil;
    if (!items.count) return;
    NSRect area = NSScreen.mainScreen.visibleFrame;
    CGFloat height = MIN(44 * items.count, 264);
    NSRect frame = NSMakeRect(NSMaxX(area)-336, NSMaxY(area)-height-12, 322, height);
    NSPanel *panel = [[NSPanel alloc] initWithContentRect:frame
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    panel.level = NSFloatingWindowLevel;
    panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorTransient;
    panel.hidesOnDeactivate = NO;
    panel.releasedWhenClosed = NO;
    panel.opaque = NO;
    panel.backgroundColor = NSColor.clearColor;
    panel.hasShadow = YES;
    NSScrollView *scroll = [[NSScrollView alloc] initWithFrame:NSMakeRect(0,0,322,height)];
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    scroll.drawsBackground = NO;
    scroll.wantsLayer = YES;
    scroll.layer.cornerRadius = 10;
    scroll.layer.masksToBounds = YES;
    NSView *list = [[NSView alloc] initWithFrame:NSMakeRect(0,0,322,44*items.count)];
    CGFloat y = list.frame.size.height;
    for (NSDictionary *item in items) {
        y -= 44;
        NSButton *button = [NSButton buttonWithTitle:@"" target:self action:@selector(open:)];
        button.frame = NSMakeRect(0,y,322,44);
        button.bordered = NO;
        button.identifier = [@"waiting:" stringByAppendingString:item[@"id"]];
        button.wantsLayer = YES;
        button.layer.backgroundColor = [NSColor colorWithSRGBRed:0.16 green:0.14 blue:0.11 alpha:1].CGColor;
        button.attributedTitle = [[NSAttributedString alloc] initWithString:item[@"label"]
            attributes:@{NSForegroundColorAttributeName:[NSColor colorWithSRGBRed:1 green:0.79 blue:0.5 alpha:1],
                         NSFontAttributeName:[NSFont systemFontOfSize:13 weight:NSFontWeightSemibold]}];
        button.cell.lineBreakMode = NSLineBreakByTruncatingMiddle;
        [list addSubview:button];
    }
    scroll.documentView = list;
    [list scrollPoint:NSMakePoint(0,list.frame.size.height-height)];
    panel.contentView = scroll;
    self.panel = panel;
    [self visibility:nil];
}
@end

void wb_waiting(const char *json) {
    @autoreleasepool {
        NSData *data = [[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding];
        NSArray *items = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        dispatch_async(dispatch_get_main_queue(), ^{
            static WBWaiting *waiting;
            if (!waiting) {
                waiting = [WBWaiting new];
                for (NSString *event in @[NSApplicationDidBecomeActiveNotification,NSApplicationDidResignActiveNotification])
                    [NSNotificationCenter.defaultCenter addObserver:waiting selector:@selector(visibility:) name:event object:nil];
            }
            [waiting show:items];
        });
    }
}
