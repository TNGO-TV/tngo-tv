import ExpoModulesCore

public class TngoChatCoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TngoChatCore")

    // Runs off the JavaScript thread, so the screen stays smooth.
    AsyncFunction("exchange") { (input: Data) -> Data in
      var length = 0
      let answer = input.withUnsafeBytes { bytes -> UnsafeMutablePointer<UInt8>? in
        guard let start = bytes.bindMemory(to: UInt8.self).baseAddress else { return nil }
        return tngo_chat_exchange(start, bytes.count, &length)
      }
      guard let answer else { throw ChatCoreException() }
      defer { tngo_chat_free(answer, length) }
      return Data(bytes: answer, count: length)
    }
  }
}

internal final class ChatCoreException: Exception, @unchecked Sendable {
  override var reason: String { "The chat core didn't answer." }
}
