{
  "targets": [
    {
      "target_name": "tailscale",
      "sources": ["src/binding.cc"],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        ".."
      ],
      "dependencies": [
        "<!(node -p \"require('node-addon-api').gyp\")"
      ],
      "libraries": [
        "-L<(module_root_dir)/..",
        "-ltailscale",
        "-lresolv"
      ],
      "cflags!": ["-fno-exceptions"],
      "cflags_cc!": ["-fno-exceptions"],
      "defines": ["NAPI_DISABLE_CPP_EXCEPTIONS"],
      "conditions": [
        [
          "OS==\"mac\"",
          {
            "libraries": [
              "-framework CoreFoundation",
              "-framework Security",
              "-framework SystemConfiguration"
            ],
            "xcode_settings": {
              "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
              "CLANG_CXX_LIBRARY": "libc++",
              "MACOSX_DEPLOYMENT_TARGET": "10.15"
            }
          }
        ],
        [
          "OS==\"linux\"",
          {
            "cflags_cc": ["-std=c++17", "-fPIC"]
          }
        ]
      ]
    }
  ]
}
