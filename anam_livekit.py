API_KEY = "YmJmOGViNDktZjJjNC00NWIwLWEyNGItZDc5NmQyNzQ2MjY3OlRmd21QZG9ITk80VDlSc0kySnNsbVZ2SjMxVVlpSGVDQlZLc2JqMkpkS1k9"

import os
from livekit.agents import Agent, AgentSession, JobContext, WorkerOptions, cli
from livekit.plugins import openai, anam, cartesia
from livekit import rtc
from asyncio import create_task


async def entrypoint(ctx: JobContext):
    await ctx.connect()
    # --- ADD THIS SECTION TO LOG TRANSCRIPTIONS ---
    @ctx.room.on("transcription_received")
    def on_transcription(transcription):
        # We only want to log if the transcription is final
        # and if it's coming from a human user (not the agent)
        for segment in transcription.segments:
            if segment.text:
                print(f"User said: {segment.text}")
    # ----------------------------------------------
    
    # Create agent session with OpenAI Realtime
    session = AgentSession(
        llm=openai.realtime.RealtimeModel(voice="alloy"),
        tts=cartesia.TTS(
            model="sonic-3",
            api_key="sk_car_y6SgM675GS7aFmW3CuCzkG",
            voice="a0a74c5a-032d-4eb9-bc2b-25e7ba32c91e"
        )
    )
    # session.stt.emit
    # # Set up transcription event handler
    # # Listen for user messages
    # @session.on("user_speech_committed")
    # async def on_user_speech(msg: openai.ChatMessage):
    #     print(f"[USER TRANSCRIPTION]: {msg.content}")

    # session.emit("user_speech_committed", on_user_speech)

    from livekit.agents import UserInputTranscribedEvent

    # Configure Anam avatar
    avatar = anam.AvatarSession(
        persona_config=anam.PersonaConfig(
            name="Mia",
            avatarId="edf6fdcb-acab-44b8-b974-ded72665ee26",
        ),
        api_key=API_KEY,
    )

    # Start the avatar and agent
    await avatar.start(session, room=ctx.room)
    await session.start(
        agent=Agent(instructions="You are a helpful assistant."),
        room=ctx.room,
    )

    # Generate initial greeting
    await session.generate_reply(instructions="Say hello to the user in english")
    await session.say("Hello, how are you?")


    @session.on("user_input_transcribed")
    def on_user_input_transcribed(event: UserInputTranscribedEvent):
        print(f"User input transcribed: {event.transcript}, "
            f"language: {event.language}, "
            f"final: {event.is_final}, "
            f"speaker id: {event.speaker_id}")
        create_task(session.say("You said: " + event.transcript))



if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))