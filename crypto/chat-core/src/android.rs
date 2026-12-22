//! The Android interface: `tv.tngo.chatcore.ChatCore.exchange(ByteArray)`.

use jni::{
    objects::{JByteArray, JClass},
    sys::jbyteArray,
    JNIEnv,
};

#[no_mangle]
pub extern "system" fn Java_tv_tngo_chatcore_ChatCore_exchange<'a>(
    env: JNIEnv<'a>,
    _class: JClass<'a>,
    input: JByteArray<'a>,
) -> jbyteArray {
    env.convert_byte_array(&input)
        .map(|input| crate::native::guarded(&input))
        .and_then(|output| env.byte_array_from_slice(&output))
        .map(|output| output.into_raw())
        .unwrap_or(std::ptr::null_mut())
}
