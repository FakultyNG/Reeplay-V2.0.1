#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <os/log.h>

@interface ReeplayStartupDiagnostics : NSObject <RCTBridgeModule>
@end

@implementation ReeplayStartupDiagnostics

RCT_EXPORT_MODULE(ReeplayStartupDiagnostics)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(log:(NSString *)marker)
{
  static os_log_t startupLog;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    startupLog = os_log_create("com.reeplayv2", "startup");
  });

  // Keep this channel marker-only so no runtime value or secret can leak.
  NSCharacterSet *allowed = [NSCharacterSet characterSetWithCharactersInString:
    @"abcdefghijklmnopqrstuvwxyz0123456789_"];
  if (marker.length == 0 || marker.length > 80 ||
      [marker rangeOfCharacterFromSet:allowed.invertedSet].location != NSNotFound) {
    marker = @"invalid_startup_marker";
  }

  os_log_with_type(startupLog, OS_LOG_TYPE_DEFAULT, "[startup] %{public}@", marker);
}

@end
