package tv.tngo.chatcore

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TngoChatCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TngoChatCore")

    // Runs off the JavaScript thread, so the screen stays smooth.
    AsyncFunction("exchange") { input: ByteArray ->
      ChatCore.exchange(input)
        ?: throw CodedException("ERR_CHAT_CORE", "The chat core didn't answer.", null)
    }
  }
}
