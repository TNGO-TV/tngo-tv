package tv.tngo.chatcore

/** The encryption core built from crypto/chat-core. */
object ChatCore {
  init {
    System.loadLibrary("tngo_chat_core")
  }

  /** One call: state in, state out. Null only if the call couldn't be made. */
  @JvmStatic
  external fun exchange(input: ByteArray): ByteArray?
}
