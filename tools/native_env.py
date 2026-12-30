# Extra script of the PlatformIO environment "native".
Import("env")  # noqa: F821

# Only for C++: Unity is written in C and gcc warns there, which -Werror turns into an error.
env.Append(CXXFLAGS=["-fno-rtti"])  # noqa: F821

# The tests read vectors and examples from spec/, wherever they are started.
spec = env.subst("$PROJECT_DIR") + "/spec"  # noqa: F821
env.Append(CPPDEFINES=[("BRICODE_SPEC_DIR", env.StringifyMacro(spec))])  # noqa: F821
