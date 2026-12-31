#import <Cocoa/Cocoa.h>

// Called from a blocking worker. AppKit owns the panel on the main thread.
char *wb_choose_root(void) {
    __block char *path = NULL;
    dispatch_sync(dispatch_get_main_queue(), ^{
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        panel.title = @"Workbench 루트 폴더 선택";
        panel.prompt = @"선택";
        panel.canChooseDirectories = YES;
        panel.canChooseFiles = NO;
        panel.canCreateDirectories = YES;
        panel.allowsMultipleSelection = NO;
        if ([panel runModal] == NSModalResponseOK && panel.URL.fileSystemRepresentation) {
            path = strdup(panel.URL.fileSystemRepresentation);
        }
    });
    return path;
}
