"""在缺少 MinGW 的 x86_64 Linux 上，用 GCC 的 Microsoft ABI 和 LLVM 的 COFF 汇编器。
仅用于无 C 运行库、固定 Win32 导入的启动程序。"""
import ctypes as c
import ctypes.util
import re
import subprocess
from pathlib import Path


def assemble(asm, filename):
    path = next((p for v in range(21, 14, -1) if (p := ctypes.util.find_library(f'LLVM-{v}'))), None)
    if not path:
        raise SystemExit('请安装 libLLVM 15–21，或使用 MinGW。')
    lib = c.CDLL(path)
    ptr, string, num = c.c_void_p, c.c_char_p, c.c_int

    def llvm(name, result, *params):
        f = getattr(lib, 'LLVM' + name)
        f.restype = result
        f.argtypes = params
        return f

    for component in ('TargetInfo', 'Target', 'TargetMC', 'AsmPrinter', 'AsmParser'):
        llvm('InitializeX86'+component, None)()
    triple = b'x86_64-pc-windows-msvc'
    target, err = ptr(), string()
    if llvm('GetTargetFromTriple', num, string, ptr, ptr)(triple, c.byref(target), c.byref(err)):
        raise RuntimeError(err.value)
    machine = llvm('CreateTargetMachine', ptr, ptr, string, string, string, num, num, num)(
        target, triple, b'generic', b'', 2, 0, 0)
    module = llvm('ModuleCreateWithName', ptr, string)(b'wenchord')
    llvm('SetTarget', None, ptr, string)(module, triple)
    raw = asm.encode()
    llvm('SetModuleInlineAsm2', None, ptr, string, c.c_size_t)(module, raw, len(raw))
    if llvm('TargetMachineEmitToFile', num, ptr, ptr, string, num, ptr)(
            machine, module, str(filename).encode(), 1, c.byref(err)):
        raise RuntimeError(err.value)
    llvm('DisposeModule', None, ptr)(module)
    llvm('DisposeTargetMachine', None, ptr)(machine)


def compile_c(source):
    flags = '-std=c11 -Wall -Wextra -Werror -S -Os -mabi=ms -mno-red-zone -ffreestanding -fshort-wchar -fpie -fno-stack-protector -fno-asynchronous-unwind-tables -fno-ident -fcf-protection=none'
    asm = subprocess.check_output(['gcc', *flags.split(), '-I.', source, '-o', '-'], text=True)
    asm = re.sub(r'^\s*\.(file|type|size|local|section\s+.note)\b.*$', '', asm, flags=re.M)
    asm = re.sub(r'\.section\s+\.rodata.*', '.section .rdata,"dr"', asm)
    asm = re.sub(r'\.section\s+\.data\.rel.*', '.data', asm)
    asm = re.sub(r'\.comm\s+([\w.]+),(\d+),(\d+)', r'.bss\n.balign \3\n\1:\n.zero \2', asm)
    return asm.replace('@PLT', '').replace('.string\t', '.asciz\t')


def imports(name, funcs):
    # GNU ld 根据导出列表产生链接时用的导入库。只链接 .a，运行时用系统 DLL。
    Path(name+'.def').write_text('LIBRARY '+name+'.dll\nEXPORTS\n'+'\n'.join(funcs)+'\n')
    subprocess.run(['ld','-m','i386pep','--dll','-e','0','--out-implib',name+'.a',
                    '-o',name+'.dll',*('--defsym='+fn+'=0' for fn in funcs),name+'.def'],check=True)
    Path(name+'.dll').unlink()
    return name+'.a'
