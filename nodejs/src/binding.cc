// Copyright (c) Tailscale Inc & AUTHORS
// SPDX-License-Identifier: BSD-3-Clause

#include <napi.h>
#include <sys/socket.h>
#include <unistd.h>
#include <cstring>

// Functions exported by Go (from libtailscale.a)
extern "C" {
    extern int TsnetNewServer();
    extern int TsnetStart(int sd);
    extern int TsnetUp(int sd);
    extern int TsnetClose(int sd);
    extern int TsnetErrmsg(int sd, char* buf, size_t buflen);
    extern int TsnetDial(int sd, char* net, char* addr, int* connOut);
    extern int TsnetSetDir(int sd, char* str);
    extern int TsnetSetHostname(int sd, char* str);
    extern int TsnetSetAuthKey(int sd, char* str);
    extern int TsnetSetControlURL(int sd, char* str);
    extern int TsnetSetEphemeral(int sd, int ephemeral);
    extern int TsnetSetLogFD(int sd, int fd);
    extern int TsnetGetIps(int sd, char* buf, size_t buflen);
    extern int TsnetGetRemoteAddr(int listener, int conn, char* buf, size_t buflen);
    extern int TsnetListen(int sd, char* net, char* addr, int* listenerOut);
    extern int TsnetLoopback(int sd, char* addrOut, size_t addrLen, char* proxyOut, char* localOut);
    extern int TsnetEnableFunnelToLocalhostPlaintextHttp1(int sd, int localhostPort);
}

// Create a new tsnet server
Napi::Value NewServer(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    int sd = TsnetNewServer();
    return Napi::Number::New(env, sd);
}

// Start the server
Napi::Value Start(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    int result = TsnetStart(sd);
    return Napi::Number::New(env, result);
}

// Bring up the server and wait for it to be ready
Napi::Value Up(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    int result = TsnetUp(sd);
    return Napi::Number::New(env, result);
}

// Close the server
Napi::Value Close(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    int result = TsnetClose(sd);
    return Napi::Number::New(env, result);
}

// Get error message
Napi::Value ErrMsg(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    char buf[1024];
    int result = TsnetErrmsg(sd, buf, sizeof(buf));

    if (result == 0) {
        return Napi::String::New(env, buf);
    }
    return Napi::String::New(env, "");
}

// Listen on a network address
Napi::Value Listen(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 3 || !info[0].IsNumber() || !info[1].IsString() || !info[2].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, network, addr)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string network = info[1].As<Napi::String>().Utf8Value();
    std::string addr = info[2].As<Napi::String>().Utf8Value();

    int listenerOut;
    int result = TsnetListen(sd, const_cast<char*>(network.c_str()),
                              const_cast<char*>(addr.c_str()), &listenerOut);

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("listener", Napi::Number::New(env, listenerOut));
    obj.Set("error", Napi::Number::New(env, result));
    return obj;
}

// Accept a connection on a listener
// This uses recvmsg to receive the file descriptor from Go
Napi::Value Accept(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Listener descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int ld = info[0].As<Napi::Number>().Int32Value();

    struct msghdr msg = {0};

    char mbuf[256];
    struct iovec io = { .iov_base = mbuf, .iov_len = sizeof(mbuf) };
    msg.msg_iov = &io;
    msg.msg_iovlen = 1;

    char cbuf[256];
    msg.msg_control = cbuf;
    msg.msg_controllen = sizeof(cbuf);

    ssize_t recv_result = recvmsg(ld, &msg, 0);

    Napi::Object obj = Napi::Object::New(env);

    if (recv_result == -1) {
        obj.Set("conn", Napi::Number::New(env, -1));
        obj.Set("error", Napi::Number::New(env, -1));
        return obj;
    }

    struct cmsghdr* cmsg = CMSG_FIRSTHDR(&msg);
    if (cmsg == nullptr) {
        obj.Set("conn", Napi::Number::New(env, -1));
        obj.Set("error", Napi::Number::New(env, -1));
        return obj;
    }

    unsigned char* data = CMSG_DATA(cmsg);
    int fd = *reinterpret_cast<int*>(data);

    obj.Set("conn", Napi::Number::New(env, fd));
    obj.Set("error", Napi::Number::New(env, 0));
    return obj;
}

// Dial a remote address
Napi::Value Dial(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 3 || !info[0].IsNumber() || !info[1].IsString() || !info[2].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, network, addr)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string network = info[1].As<Napi::String>().Utf8Value();
    std::string addr = info[2].As<Napi::String>().Utf8Value();

    int connOut;
    int result = TsnetDial(sd, const_cast<char*>(network.c_str()),
                           const_cast<char*>(addr.c_str()), &connOut);

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("conn", Napi::Number::New(env, connOut));
    obj.Set("error", Napi::Number::New(env, result));
    return obj;
}

// Set configuration directory
Napi::Value SetDir(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, dir)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string dir = info[1].As<Napi::String>().Utf8Value();

    int result = TsnetSetDir(sd, const_cast<char*>(dir.c_str()));
    return Napi::Number::New(env, result);
}

// Set hostname
Napi::Value SetHostname(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, hostname)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string hostname = info[1].As<Napi::String>().Utf8Value();

    int result = TsnetSetHostname(sd, const_cast<char*>(hostname.c_str()));
    return Napi::Number::New(env, result);
}

// Set auth key
Napi::Value SetAuthKey(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, authkey)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string authkey = info[1].As<Napi::String>().Utf8Value();

    int result = TsnetSetAuthKey(sd, const_cast<char*>(authkey.c_str()));
    return Napi::Number::New(env, result);
}

// Set control URL
Napi::Value SetControlURL(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsString()) {
        Napi::TypeError::New(env, "Expected (sd, controlUrl)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    std::string controlUrl = info[1].As<Napi::String>().Utf8Value();

    int result = TsnetSetControlURL(sd, const_cast<char*>(controlUrl.c_str()));
    return Napi::Number::New(env, result);
}

// Set ephemeral mode
Napi::Value SetEphemeral(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsBoolean()) {
        Napi::TypeError::New(env, "Expected (sd, ephemeral)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    bool ephemeral = info[1].As<Napi::Boolean>().Value();

    int result = TsnetSetEphemeral(sd, ephemeral ? 1 : 0);
    return Napi::Number::New(env, result);
}

// Set log file descriptor
Napi::Value SetLogFD(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsNumber()) {
        Napi::TypeError::New(env, "Expected (sd, fd)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    int fd = info[1].As<Napi::Number>().Int32Value();

    int result = TsnetSetLogFD(sd, fd);
    return Napi::Number::New(env, result);
}

// Get IPs
Napi::Value GetIPs(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    char buf[256];
    int result = TsnetGetIps(sd, buf, sizeof(buf));

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("ips", Napi::String::New(env, result == 0 ? buf : ""));
    obj.Set("error", Napi::Number::New(env, result));
    return obj;
}

// Get remote address for a connection
Napi::Value GetRemoteAddr(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsNumber()) {
        Napi::TypeError::New(env, "Expected (listener, conn)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int listener = info[0].As<Napi::Number>().Int32Value();
    int conn = info[1].As<Napi::Number>().Int32Value();
    char buf[256];
    int result = TsnetGetRemoteAddr(listener, conn, buf, sizeof(buf));

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("addr", Napi::String::New(env, result == 0 ? buf : ""));
    obj.Set("error", Napi::Number::New(env, result));
    return obj;
}

// Start loopback server
Napi::Value Loopback(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Server descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    char addrOut[256];
    char proxyOut[33];
    char localOut[33];

    int result = TsnetLoopback(sd, addrOut, sizeof(addrOut), proxyOut, localOut);

    Napi::Object obj = Napi::Object::New(env);
    obj.Set("addr", Napi::String::New(env, result == 0 ? addrOut : ""));
    obj.Set("proxyCred", Napi::String::New(env, result == 0 ? proxyOut : ""));
    obj.Set("localApiCred", Napi::String::New(env, result == 0 ? localOut : ""));
    obj.Set("error", Napi::Number::New(env, result));
    return obj;
}

// Enable Funnel
Napi::Value EnableFunnel(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsNumber() || !info[1].IsNumber()) {
        Napi::TypeError::New(env, "Expected (sd, localhostPort)").ThrowAsJavaScriptException();
        return env.Null();
    }

    int sd = info[0].As<Napi::Number>().Int32Value();
    int port = info[1].As<Napi::Number>().Int32Value();

    int result = TsnetEnableFunnelToLocalhostPlaintextHttp1(sd, port);
    return Napi::Number::New(env, result);
}

// Close a listener
Napi::Value CloseListener(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Listener descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int ld = info[0].As<Napi::Number>().Int32Value();
    int result = close(ld);
    return Napi::Number::New(env, result);
}

// Close a connection
Napi::Value CloseConn(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsNumber()) {
        Napi::TypeError::New(env, "Connection descriptor expected").ThrowAsJavaScriptException();
        return env.Null();
    }

    int fd = info[0].As<Napi::Number>().Int32Value();
    int result = close(fd);
    return Napi::Number::New(env, result);
}

// Initialize module
Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("newServer", Napi::Function::New(env, NewServer));
    exports.Set("start", Napi::Function::New(env, Start));
    exports.Set("up", Napi::Function::New(env, Up));
    exports.Set("close", Napi::Function::New(env, Close));
    exports.Set("errMsg", Napi::Function::New(env, ErrMsg));
    exports.Set("listen", Napi::Function::New(env, Listen));
    exports.Set("accept", Napi::Function::New(env, Accept));
    exports.Set("dial", Napi::Function::New(env, Dial));
    exports.Set("setDir", Napi::Function::New(env, SetDir));
    exports.Set("setHostname", Napi::Function::New(env, SetHostname));
    exports.Set("setAuthKey", Napi::Function::New(env, SetAuthKey));
    exports.Set("setControlURL", Napi::Function::New(env, SetControlURL));
    exports.Set("setEphemeral", Napi::Function::New(env, SetEphemeral));
    exports.Set("setLogFD", Napi::Function::New(env, SetLogFD));
    exports.Set("getIPs", Napi::Function::New(env, GetIPs));
    exports.Set("getRemoteAddr", Napi::Function::New(env, GetRemoteAddr));
    exports.Set("loopback", Napi::Function::New(env, Loopback));
    exports.Set("enableFunnel", Napi::Function::New(env, EnableFunnel));
    exports.Set("closeListener", Napi::Function::New(env, CloseListener));
    exports.Set("closeConn", Napi::Function::New(env, CloseConn));
    return exports;
}

NODE_API_MODULE(tailscale, Init)
