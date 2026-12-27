#import <Foundation/Foundation.h>
#import <IOKit/IOKitLib.h>
#import <mach/mach.h>
#import <net/if.h>
#import <net/route.h>
#import <sys/mount.h>
#import <sys/sysctl.h>

// Counters are absolute. Rust computes rates only across two successful reads.
static NSArray *processorTicks(void) {
    processor_info_array_t data = NULL;
    mach_msg_type_number_t words = 0;
    natural_t count = 0;
    mach_port_t host = mach_host_self();
    kern_return_t status = host_processor_info(host, PROCESSOR_CPU_LOAD_INFO, &count, &data, &words);
    mach_port_deallocate(mach_task_self(), host);
    if (status != KERN_SUCCESS) return @[];
    NSMutableArray *ticks = [NSMutableArray array];
    processor_cpu_load_info_t loads = (processor_cpu_load_info_t)data;
    for (unsigned i = 0; i < count; i++) {
        natural_t *v = loads[i].cpu_ticks;
        [ticks addObject:@[@(v[CPU_STATE_USER]), @(v[CPU_STATE_SYSTEM]),
                           @(v[CPU_STATE_IDLE]), @(v[CPU_STATE_NICE])]];
    }
    vm_deallocate(mach_task_self(), (vm_address_t)data, words * sizeof(integer_t));
    return ticks;
}

static NSArray *networkBytes(void) {
    int mib[] = {CTL_NET, PF_ROUTE, 0, 0, NET_RT_IFLIST2, 0};
    size_t len = 0;
    if (sysctl(mib, 6, NULL, &len, NULL, 0) || !len) return nil;
    NSMutableData *buf = [NSMutableData dataWithLength:len];
    if (sysctl(mib, 6, buf.mutableBytes, &len, NULL, 0)) return nil;
    uint64_t rx = 0, tx = 0;
    for (size_t off = 0; off + sizeof(struct if_msghdr) <= len;) {
        struct if_msghdr2 *msg = (struct if_msghdr2 *)((char *)buf.bytes + off);
        if (!msg->ifm_msglen || off + msg->ifm_msglen > len) return nil;
        if (msg->ifm_type == RTM_IFINFO2 && msg->ifm_msglen >= sizeof(*msg)) {
            char name[IF_NAMESIZE];
            if (if_indextoname(msg->ifm_index, name) && !strncmp(name, "en", 2)) {
                rx += msg->ifm_data.ifi_ibytes;
                tx += msg->ifm_data.ifi_obytes;
            }
        }
        off += msg->ifm_msglen;
    }
    return @[@(rx), @(tx)];
}

static NSArray *diskBytes(void) {
    io_iterator_t iter;
    if (IOServiceGetMatchingServices(MACH_PORT_NULL,
            IOServiceMatching("IOBlockStorageDriver"), &iter)) return nil;
    uint64_t read = 0, written = 0;
    BOOL found = NO;
    io_object_t drive;
    while ((drive = IOIteratorNext(iter))) {
        NSDictionary *stats = CFBridgingRelease(IORegistryEntryCreateCFProperty(
            drive, CFSTR("Statistics"), kCFAllocatorDefault, 0));
        if (stats[@"Bytes (Read)"] && stats[@"Bytes (Write)"]) {
            read += [stats[@"Bytes (Read)"] unsignedLongLongValue];
            written += [stats[@"Bytes (Write)"] unsignedLongLongValue];
            found = YES;
        }
        IOObjectRelease(drive);
    }
    IOObjectRelease(iter);
    return found ? @[@(read), @(written)] : nil;
}

static NSDictionary *memoryInfo(void) {
    vm_statistics64_data_t vm = {0};
    mach_msg_type_number_t count = HOST_VM_INFO64_COUNT;
    mach_port_t host = mach_host_self();
    kern_return_t status = host_statistics64(host, HOST_VM_INFO64, (host_info64_t)&vm, &count);
    mach_port_deallocate(mach_task_self(), host);
    if (status != KERN_SUCCESS) return nil;
    int level = 0;
    size_t n = sizeof(level);
    sysctlbyname("kern.memorystatus_vm_pressure_level", &level, &n, NULL, 0);
    struct xsw_usage swap = {0};
    n = sizeof(swap);
    if (sysctlbyname("vm.swapusage", &swap, &n, NULL, 0)) return nil;
    uint64_t p = vm_kernel_page_size;
    uint64_t app = vm.internal_page_count - MIN(vm.purgeable_count, vm.internal_page_count);
    return @{@"total_bytes": @(NSProcessInfo.processInfo.physicalMemory),
        @"used_bytes": @((app + vm.wire_count + vm.compressor_page_count) * p),
        @"free_bytes": @(vm.free_count * p), @"wired_bytes": @(vm.wire_count * p),
        @"active_bytes": @(vm.active_count * p), @"inactive_bytes": @(vm.inactive_count * p),
        @"compressed_bytes": @(vm.compressor_page_count * p),
        @"swap_used_bytes": @(swap.xsu_used), @"swap_total_bytes": @(swap.xsu_total),
        @"pressure": level == 1 ? @"normal" : level == 2 ? @"warning" : level == 4 ? @"critical" : @"unknown",
        @"page_size": @(p), @"available": @YES};
}

// The driver may omit these counters. Never turn a missing reading into zero.
static NSDictionary *gpuInfo(void) {
    io_service_t gpu = IOServiceGetMatchingService(MACH_PORT_NULL, IOServiceMatching("IOAccelerator"));
    if (!gpu) return nil;
    NSDictionary *stats = CFBridgingRelease(IORegistryEntryCreateCFProperty(
        gpu, CFSTR("PerformanceStatistics"), kCFAllocatorDefault, 0));
    IOObjectRelease(gpu);
    NSMutableDictionary *sample = [NSMutableDictionary dictionary];
    NSDictionary *keys = @{@"Device Utilization %": @"utilization",
                           @"Renderer Utilization %": @"renderer",
                           @"Tiler Utilization %": @"tiler"};
    for (NSString *key in keys) {
        NSNumber *value = stats[key];
        if ([value isKindOfClass:NSNumber.class] && value.doubleValue >= 0 && value.doubleValue <= 100)
            sample[keys[key]] = value;
    }
    return sample[@"utilization"] ? sample : nil;
}

// Keep benchmark polling independent from UI updates and expensive I/O counters.
int sudotop_benchmark_sample(uint64_t *used) {
    @autoreleasepool {
        NSDictionary *memory = memoryInfo();
        *used = [memory[@"used_bytes"] unsignedLongLongValue];
        return (int)NSProcessInfo.processInfo.thermalState;
    }
}

// Return a single owned UTF-8 buffer. No Objective-C references cross the FFI.
char *sudotop_read(void) {
    @autoreleasepool {
        NSProcessInfo *info = NSProcessInfo.processInfo;
        char brand[256] = {0};
        size_t n = sizeof(brand);
        sysctlbyname("machdep.cpu.brand_string", brand, &n, NULL, 0);
        double load[3];
        struct statfs vol;
        BOOL disk = statfs("/System/Volumes/Data", &vol) == 0;
        BOOL loads = getloadavg(load, 3) == 3;
        struct timeval boot;
        n = sizeof(boot);
        BOOL bootOK = !sysctlbyname("kern.boottime", &boot, &n, NULL, 0);
        NSArray *states = @[@"Nominal", @"Fair", @"Serious", @"Critical"];
        NSInteger thermal = info.thermalState;
        NSDictionary *hw = @{@"cpu_brand": @(brand), @"memory_bytes": @(info.physicalMemory),
            @"cpu_cores": @(info.processorCount), @"available": @YES,
            @"os_version": info.operatingSystemVersionString,
            @"uptime_secs": bootOK ? @(time(NULL) - boot.tv_sec) : NSNull.null,
            @"thermal": (thermal >= 0 && thermal < (NSInteger)states.count) ? states[thermal] : NSNull.null,
            @"disk_total": disk ? @(vol.f_blocks * vol.f_bsize) : NSNull.null,
            @"disk_free": disk ? @(vol.f_bavail * vol.f_bsize) : NSNull.null,
            @"load_1": loads ? @(load[0]) : NSNull.null, @"load_5": loads ? @(load[1]) : NSNull.null,
            @"load_15": loads ? @(load[2]) : NSNull.null};
        NSDictionary *sample = @{@"hardware": hw, @"gpu": gpuInfo() ?: NSNull.null, @"ticks": processorTicks(),
            @"memory": memoryInfo() ?: NSNull.null, @"disk": diskBytes() ?: NSNull.null,
            @"net": networkBytes() ?: NSNull.null};
        NSData *json = [NSJSONSerialization dataWithJSONObject:sample options:0 error:nil];
        return json ? strndup(json.bytes, json.length) : NULL;
    }
}
