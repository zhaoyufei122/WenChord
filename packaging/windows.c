// WenChord Windows x64 启动器。由 release.py 生成安装清单和固定的运行时摘要。
// 不调用命令解释器，不写注册表，程序文件按版本分开，问答由本机服务保存。
typedef unsigned int U32;
typedef unsigned long long U64;
typedef unsigned short W;
typedef const W *Str;
typedef unsigned char Byte;
typedef void *Handle;
typedef struct { Str name; U32 offset, size; } Asset;
typedef struct { U32 cb; Byte rest[100]; } StartupInfo;
typedef struct { Handle process, thread; U32 pid, tid; } ProcessInfo;
typedef struct { U64 space[6]; } Msg;

extern U32 GetEnvironmentVariableW(Str,W*,U32);
extern int CreateDirectoryW(Str,void*);
extern int SetCurrentDirectoryW(Str);
extern U32 GetLastError(void);
extern Handle CreateMutexW(void*,int,Str);
extern Handle CreateFileW(Str,U32,U32,void*,U32,U32,void*);
extern int ReadFile(Handle,void*,U32,U32*,void*);
extern int WriteFile(Handle,const void*,U32,U32*,void*);
extern int CloseHandle(Handle);
extern int MoveFileExW(Str,Str,U32);
extern int DeleteFileW(Str);
extern int CreateProcessW(Str,W*,void*,void*,int,U32,void*,Str,StartupInfo*,ProcessInfo*);
extern U32 WaitForSingleObject(Handle,U32);
extern int GetExitCodeProcess(Handle,U32*);
extern void ExitProcess(U32) __attribute__((noreturn));
extern int MessageBoxW(Handle,Str,Str,U32);
extern Handle CreateWindowExW(U32,Str,Str,U32,int,int,int,int,Handle,Handle,Handle,void*);
extern int UpdateWindow(Handle);
extern int DestroyWindow(Handle);
extern int PeekMessageW(Msg*,Handle,U32,U32,U32);
extern U64 DispatchMessageW(Msg*);
extern int IsWindow(Handle);
extern Handle InternetOpenW(Str,U32,Str,Str,U32);
extern Handle InternetOpenUrlW(Handle,Str,Str,U32,U32,U64);
extern int InternetReadFile(Handle,void*,U32,U32*);
extern int InternetCloseHandle(Handle);
extern int BCryptOpenAlgorithmProvider(Handle*,Str,Str,U32);
extern int BCryptCreateHash(Handle,Handle*,void*,U32,void*,U32,U32);
extern int BCryptHashData(Handle,Byte*,U32,U32);
extern int BCryptFinishHash(Handle,Byte*,U32,U32);
extern int BCryptDestroyHash(Handle);
extern int BCryptCloseAlgorithmProvider(Handle,U32);

extern const Byte assets[];
#include "bundle.h"

#define BAD_FILE ((Handle)-1)
#define EXISTS 183
#define COUNT(x) (sizeof(x)/sizeof((x)[0]))
static const W title[]=L"问弦 WenChord";
static W root[260], app[260], node[260], command[560];
static Byte buffer[65536];
static StartupInfo startup;
static ProcessInfo process;
static Handle progress;

static void error(Str reason) {
    if (progress) DestroyWindow(progress);
    MessageBoxW(0,reason,title,0x10);
    ExitProcess(1);
}

static void join(W *out, Str left, Str right) {
    while (*left) *out++=*left++;
    while (*right) *out++=*right++;
    *out=0;
}

static void mkdirApp(Str dir) {
    if (!CreateDirectoryW(dir,0) && GetLastError()!=EXISTS)
        error(L"无法创建问弦文件夹。请检查当前账号的本地应用目录和磁盘空间。");
}

static Handle openRead(Str file) {
    return CreateFileW(file,0x80000000,1,0,3,0x80,0);
}

static Handle openWrite(Str file) {
    return CreateFileW(file,0x40000000,0,0,2,0x80,0);
}

static int same(const Byte *a,const Byte *b,U32 len) {
    while (len--) if (*a++!=*b++) return 0;
    return 1;
}

static int installed(const Asset *item) {
    Handle file=openRead(item->name);
    if (file==BAD_FILE) return 0;
    U32 offset=0,got;
    int ok=0;
    while (ReadFile(file,buffer,sizeof(buffer),&got,0)) {
        if (!got) { ok=offset==item->size; break; }
        if (got>item->size-offset || !same(buffer,assets+item->offset+offset,got)) break;
        offset+=got;
    }
    CloseHandle(file);
    return ok;
}

static void install(void) {
    mkdirApp(app);
    if (!SetCurrentDirectoryW(app)) error(L"无法进入程序目录。");
    for (U32 i=0;i<COUNT(dirs);i++) mkdirApp(dirs[i]);
    for (U32 i=0;i<COUNT(files);i++) {
        const Asset *item=&files[i];
        if (installed(item)) continue;
        Handle out=openWrite(L"install.tmp");
        U32 size=0;
        if (out==BAD_FILE) error(L"程序目录无法写入。请稍后再试。");
        int ok=WriteFile(out,assets+item->offset,item->size,&size,0);
        CloseHandle(out);
        if (!ok || size!=item->size || !MoveFileExW(L"install.tmp",item->name,1))
            error(L"保存问弦组件失败，请检查磁盘空间。");
    }
}

static int verified(Str path) {
    Handle file=openRead(path);
    if (file==BAD_FILE) return 0;
    Handle provider=0,hash=0;
    Byte digest[32];
    U32 got;
    int ok=0;
    if (!BCryptOpenAlgorithmProvider(&provider,L"SHA256",0,0) &&
        !BCryptCreateHash(provider,&hash,0,0,0,0,0)) {
        while (ReadFile(file,buffer,sizeof(buffer),&got,0)) {
            if (!got) {
                ok=!BCryptFinishHash(hash,digest,32,0) && same(digest,expected,32);
                break;
            }
            if (BCryptHashData(hash,buffer,got,0)) break;
        }
    }
    if (hash) BCryptDestroyHash(hash);
    if (provider) BCryptCloseAlgorithmProvider(provider,0);
    CloseHandle(file);
    return ok;
}

static int download(Str temp) {
    // 使用系统网络和证书校验。禁止把下载内容写入浏览器缓存。
    Handle session=InternetOpenW(L"WenChord",0,0,0,0);
    if (!session) return 0;
    Handle req=InternetOpenUrlW(session,nodeURL,0,0,0x84800000,0);
    int ok=0;
    if (req) {
        Handle out=openWrite(temp);
        if (out!=BAD_FILE) {
            U32 got,written,total=0;
            Msg msg;
            while (InternetReadFile(req,buffer,sizeof(buffer),&got)) {
                while (PeekMessageW(&msg,0,0,0,1)) DispatchMessageW(&msg);
                if (!IsWindow(progress)) break;
                if (!got) { ok=1; break; }
                total+=got;
                if (total>160*1024*1024 || !WriteFile(out,buffer,got,&written,0) || written!=got) break;
            }
            CloseHandle(out);
        }
        InternetCloseHandle(req);
    }
    InternetCloseHandle(session);
    return ok;
}

static void ensureRuntime(void) {
    if (verified(node)) return;
    if (MessageBoxW(0,L"首次打开需要联网，从 nodejs.org 下载并校验 Node.js 运行环境。\n\n程序保存在当前用户的本地应用目录。是否继续？",title,0x41)!=1)
        ExitProcess(0);
    progress=CreateWindowExW(0,L"STATIC",L"问弦正在下载并校验运行环境，请稍候…",0x10c00201,
                              (int)0x80000000,0,430,116,0,0,0,0);
    if (progress) UpdateWindow(progress);
    Str tmp=L"node.download";
    if (!download(tmp) || !verified(tmp) || !MoveFileExW(tmp,node,1)) {
        DeleteFileW(tmp);
        error(L"下载、校验或保存运行环境失败，未运行下载文件。请确认能访问 nodejs.org，检查磁盘空间，再双击问弦。");
    }
    if (progress) DestroyWindow(progress);
    progress=0;
}

void entry(void) {
    Handle lock=CreateMutexW(0,1,L"Local\\WenChordLaunch");
    if (!lock || GetLastError()==EXISTS) ExitProcess(0);
    U32 count=GetEnvironmentVariableW(L"LOCALAPPDATA",root,COUNT(root));
    if (!count || count+pathMargin>=COUNT(root)) error(L"本地应用目录不存在或路径过长。");
    join(root,root,L"\\WenChord");
    mkdirApp(root);
    join(app,root,applicationFolder);
    join(node,root,nodeFile);
    install();
    ensureRuntime();
    join(command,L"\"",node);
    join(command,command,L"\" \"serve.mjs\"");
    startup.cb=sizeof(startup);
    // 在独立工作目录启动本机服务。浏览器和端口复用由 serve.mjs 负责。
    if (!CreateProcessW(node,command,0,0,0,0x08000000,0,app,&startup,&process))
        error(L"无法启动运行环境，请确认使用 64 位 Windows 10 或 11。");
    CloseHandle(process.thread);
    U32 code=1;
    if (WaitForSingleObject(process.process,30000)==0) GetExitCodeProcess(process.process,&code);
    CloseHandle(process.process);
    if (code) error(L"启动失败，请检查本机端口 4186 和用户目录中的 .wenchord\\server.log。");
    ExitProcess(0);
}
