#import <stddef.h>
#import <stdint.h>

/** One call into the encryption core. Give the result back with tngo_chat_free. */
uint8_t *_Nullable tngo_chat_exchange(const uint8_t *_Nonnull input, size_t length,
                                      size_t *_Nonnull out_length);
void tngo_chat_free(uint8_t *_Nullable pointer, size_t length);
