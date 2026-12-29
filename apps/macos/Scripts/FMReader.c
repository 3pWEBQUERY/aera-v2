#define PY_SSIZE_T_CLEAN
#include <Python.h>
#include <mach-o/dyld.h>
#include <libgen.h>
#include <limits.h>

// This helper has a single entry point. Neither user site-packages nor the
// working directory, shell environment or user-supplied scripts are searched.
static int add_path(PyConfig *config, const char *base, const char *suffix) {
    char file[PATH_MAX];
    if (snprintf(file, sizeof(file), "%s/%s", base, suffix) >= sizeof(file)) return 0;
    wchar_t *path = Py_DecodeLocale(file, NULL);
    if (!path) return 0;
    PyStatus status = PyWideStringList_Append(&config->module_search_paths, path);
    PyMem_RawFree(path);
    return !PyStatus_Exception(status);
}
int main(int argc, char **argv) {
    if (argc != 3) return 1;
    char local[PATH_MAX], binary[PATH_MAX];
    uint32_t len = sizeof(local);
    if (_NSGetExecutablePath(local, &len) != 0 || !realpath(local, binary)) return 2;
    char *base = dirname(binary);
    PyConfig cfg;
    PyConfig_InitIsolatedConfig(&cfg);
    cfg.site_import = 0;
    cfg.write_bytecode = 0;
    cfg.parse_argv = 0;
    cfg.module_search_paths_set = 1;
    if (PyStatus_Exception(PyConfig_SetBytesArgv(&cfg, argc, argv)) ||
        !add_path(&cfg, base, "../Frameworks") ||
        !add_path(&cfg, base, "../Resources/OvateoReader.zip") ||
        PyStatus_Exception(Py_InitializeFromConfig(&cfg))) return 3;
    PyConfig_Clear(&cfg);
    int rc = PyRun_SimpleString("from ovateo_reader import run\nrun()");
    return Py_FinalizeEx() < 0 || rc != 0 ? 4 : 0;
}
