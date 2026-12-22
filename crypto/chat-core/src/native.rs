//! The C interface, used by the phone app on iPhone.

use std::panic::catch_unwind;

/// Runs one call without letting a panic cross the language boundary.
pub fn guarded(input: &[u8]) -> Vec<u8> {
    catch_unwind(|| crate::exchange(input)).unwrap_or_else(|_| {
        let json = b"{\"error\":\"library\"}";
        let mut out = vec![0; 8];
        out.extend_from_slice(&(json.len() as u32).to_be_bytes());
        out.extend_from_slice(json);
        out
    })
}

/// Runs one call. The result must be given back with `tngo_chat_free`.
///
/// # Safety
/// `input` must point to `length` readable bytes and `out_length` to a
/// writable `usize`.
#[no_mangle]
pub unsafe extern "C" fn tngo_chat_exchange(
    input: *const u8,
    length: usize,
    out_length: *mut usize,
) -> *mut u8 {
    if input.is_null() || out_length.is_null() {
        return std::ptr::null_mut();
    }
    let result = guarded(std::slice::from_raw_parts(input, length)).into_boxed_slice();
    *out_length = result.len();
    Box::into_raw(result).cast()
}

/// Wipes and releases a result of `tngo_chat_exchange`.
///
/// # Safety
/// `pointer` and `length` must be exactly what `tngo_chat_exchange` returned,
/// and must not be used again.
#[no_mangle]
pub unsafe extern "C" fn tngo_chat_free(pointer: *mut u8, length: usize) {
    if !pointer.is_null() {
        let mut result = Box::from_raw(std::ptr::slice_from_raw_parts_mut(pointer, length));
        zeroize::Zeroize::zeroize(&mut result[..]);
    }
}
