/* Fixed, copy-only Cloudflare RTMPS transport.
 * Credential arrives on private fd 3; never in argv, environment or logs.
 * Build against the already validated FFmpeg 8.1.2 libraries.
 */
#include <libavformat/avformat.h>
#include <libavutil/avutil.h>
#include <libavutil/mathematics.h>
#include <libavutil/time.h>
#include <signal.h>
#include <sys/prctl.h>
#include <unistd.h>
#include <string.h>
#include <stdio.h>
#include <errno.h>
#include <stdint.h>
#include <stdlib.h>

#define ENDPOINT "rtmps://live.cloudflare.com:443/live/"
static volatile sig_atomic_t interrupted;
static void stop(int signal_number) { (void)signal_number; interrupted = 1; }
static int abort_io(void *opaque) { (void)opaque; return interrupted; }
static int key_char(unsigned char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
           (c >= '0' && c <= '9') || c == '_' || c == '-';
}
int main(int argc, char **argv) {
    if (strcmp(av_version_info(), "8.1.2") != 0) return 70;
    if (argc == 2 && strcmp(argv[1], "--version") == 0) {
        puts("TNGO-CLOUDFLARE-REMUX/1 ffmpeg=8.1.2");
        return 0;
    }
    if (argc != 2 || argv[1][0] != '/' || strlen(argv[1]) > 4096) return 70;
    av_log_set_level(AV_LOG_QUIET);
    struct sigaction action = {0};
    action.sa_handler = stop;
    sigemptyset(&action.sa_mask);
    sigaction(SIGTERM, &action, NULL);
    sigaction(SIGINT, &action, NULL);
    signal(SIGPIPE, SIG_IGN);
    // Never keep forwarding buffered media if the supervising authority dies.
    pid_t parent = getppid();
    if (prctl(PR_SET_PDEATHSIG, SIGTERM) != 0 || getppid() != parent) return 70;
    unsigned char key[513] = {0};
    size_t key_length = 0;
    for (;;) {
        ssize_t got = read(3, key + key_length, sizeof(key) - key_length);
        if (got < 0) { if (errno == EINTR && !interrupted) continue; return 70; }
        if (got == 0) break;
        key_length += (size_t)got;
        if (key_length > 512) return 70;
    }
    close(3);
    if (interrupted || key_length < 16) return 70;
    for (size_t i = 0; i < key_length; i++) if (!key_char(key[i])) return 70;
    key[key_length] = 0;
    AVFormatContext *input = avformat_alloc_context(), *output = NULL;
    AVPacket *packet = av_packet_alloc();
    AVDictionary *options = NULL;
    int result = 70, io_opened = 0, input_eof = 0;
    int video_count = 0, audio_count = 0;
    uint64_t video_packets = 0, audio_packets = 0;
    int64_t first_timestamp = AV_NOPTS_VALUE, playback_started = 0;
    if (!input || !packet) goto done;
    input->interrupt_callback = (AVIOInterruptCB){abort_io, NULL};
    input->probesize = 8192;
    input->max_analyze_duration = 1000000;
    if (avformat_open_input(&input, "pipe:0", av_find_input_format("flv"), NULL) < 0 ||
        avformat_find_stream_info(input, NULL) < 0 || input->nb_streams < 1 || input->nb_streams > 2) goto done;
    if (avformat_alloc_output_context2(&output, NULL, "flv", ENDPOINT) < 0 || !output) goto done;
    output->interrupt_callback = (AVIOInterruptCB){abort_io, NULL};
    output->flags |= AVFMT_FLAG_FLUSH_PACKETS;
    for (unsigned i = 0; i < input->nb_streams; i++) {
        AVCodecParameters *parameters = input->streams[i]->codecpar;
        if (parameters->codec_type == AVMEDIA_TYPE_VIDEO && parameters->codec_id == AV_CODEC_ID_H264) video_count++;
        else if (parameters->codec_type == AVMEDIA_TYPE_AUDIO && parameters->codec_id == AV_CODEC_ID_AAC) audio_count++;
        else goto done;
        AVStream *stream = avformat_new_stream(output, NULL);
        if (!stream || avcodec_parameters_copy(stream->codecpar, parameters) < 0) goto done;
        stream->codecpar->codec_tag = 0;
        stream->time_base = input->streams[i]->time_base;
    }
    if (video_count != 1 || audio_count > 1) goto done;
    if (av_dict_set(&options, "rtmp_app", "live", 0) < 0 ||
        av_dict_set(&options, "rtmp_playpath", (char *)key, 0) < 0 ||
        av_dict_set(&options, "tls_verify", "1", 0) < 0 ||
        av_dict_set(&options, "ca_file", argv[1], 0) < 0 ||
        av_dict_set(&options, "rw_timeout", "10000000", 0) < 0) goto done;
    memset(key, 0, sizeof(key));
    if (avio_open2(&output->pb, ENDPOINT, AVIO_FLAG_WRITE, &output->interrupt_callback, &options) < 0) goto done;
    io_opened = 1;
    // Unrecognized options must not silently weaken TLS or credential routing.
    if (av_dict_count(options) != 0 || avformat_write_header(output, NULL) < 0) goto done;
    for (;;) {
        int read_result = av_read_frame(input, packet);
        if (read_result == AVERROR_EOF) { input_eof = 1; break; }
        if (read_result < 0 || interrupted || packet->stream_index < 0 ||
            (unsigned)packet->stream_index >= input->nb_streams || packet->size < 0 || packet->size > 32 * 1024 * 1024) goto done;
        unsigned index = (unsigned)packet->stream_index;
        // Demux probing can buffer retained input. Preserve its packet pacing
        // instead of bursting a whole buffered window into the live provider.
        int64_t timestamp = packet->dts != AV_NOPTS_VALUE ? packet->dts : packet->pts;
        if (timestamp == AV_NOPTS_VALUE) goto done;
        timestamp = av_rescale_q(timestamp, input->streams[index]->time_base, AV_TIME_BASE_Q);
        if (first_timestamp == AV_NOPTS_VALUE) {
            first_timestamp = timestamp;
            playback_started = av_gettime_relative();
        }
        int64_t target, offset, delay;
        if (__builtin_sub_overflow(timestamp, first_timestamp, &offset) ||
            __builtin_add_overflow(playback_started, offset, &target) ||
            __builtin_sub_overflow(target, av_gettime_relative(), &delay)) goto done;
        if (delay > 60000000) goto done;
        while (delay > 0 && !interrupted) {
            av_usleep((unsigned)(delay > 10000 ? 10000 : delay));
            delay = target - av_gettime_relative();
        }
        if (interrupted) goto done;
        av_packet_rescale_ts(packet, input->streams[index]->time_base, output->streams[index]->time_base);
        packet->pos = -1;
        if (av_interleaved_write_frame(output, packet) < 0) goto done;
        if (input->streams[index]->codecpar->codec_type == AVMEDIA_TYPE_VIDEO) video_packets++;
        else audio_packets++;
        av_packet_unref(packet);
    }
    if (!input_eof || interrupted || video_packets < 1 || av_write_trailer(output) < 0) goto done;
    if (avio_closep(&output->pb) < 0) { io_opened = 0; goto done; }
    io_opened = 0;
    if (interrupted) goto done;
    printf("{\"version\":1,\"videoPackets\":%llu,\"audioPackets\":%llu,\"providerDeliveryVerified\":false}\n",
           (unsigned long long)video_packets, (unsigned long long)audio_packets);
    result = 0;
done:
    memset(key, 0, sizeof(key));
    av_dict_free(&options);
    if (io_opened) avio_closep(&output->pb);
    av_packet_free(&packet);
    avformat_close_input(&input);
    avformat_free_context(output);
    if (result != 0) fputs("CAPTURE_NATIVE_COPY_FAILED\n", stderr);
    return result;
}
