// A question of the agent itself to the service, on a connection of its own: the one the window's commands go through passes
// every answer on to the window.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;

namespace RegulatedSpace.Files
{
    static class NetService
    {
        /// <summary>As ServiceLink waits; a folder with a million files is counted for longer than a minute.</summary>
        public const int AnswerMs = 115000;
        const int ConnectMs = 30000;
        const long Hello = 1, Question = 2;

        /// <summary>The answer; its refusal is thrown.</summary>
        public static Dictionary<string, object> Ask(JObj call) { return Ask(call, AnswerMs); }

        public static Dictionary<string, object> Ask(JObj call, int answerMs)
        {
            for (int attempt = 0; ; attempt++)
            {
                bool asked = false;
                Dictionary<string, object> said = null;
                string failed = "";
                using (Stream s = PipeLink.Connect(ConnectMs))
                {
                    Thread t = new Thread(delegate()
                    {
                        try
                        {
                            LineReader answers = new LineReader(s);
                            Say(s, new JObj().Set("id", Hello).Set("cmd", "hello"));
                            Listen(answers, Hello);
                            asked = true;
                            Say(s, call.Set("id", Question));
                            said = Listen(answers, Question);
                        }
                        catch (IOException e) { failed = e.Message; }
                        catch (InvalidOperationException e) { failed = e.Message; }
                        catch (OperationCanceledException e) { failed = e.Message; }
                        catch (DecoderFallbackException e) { failed = e.Message; }
                        catch (FormatException e) { failed = e.Message; }
                    });
                    t.IsBackground = true;
                    t.Start();
                    if (!t.Join(answerMs)) throw new Refusal(Codes.Failed, "Usługa pomocnika nie odpowiedziała na czas.");
                }
                if (said != null && Json.Bool(said, "ok", false)) return said;
                if (said != null) throw new Refusal(Json.Str(said, "code") ?? Codes.Failed, Json.Str(said, "error") ?? "Usługa pomocnika odmówiła.");
                // A service that is just ending accepts and hangs up, and then nothing was asked yet. What was asked may have been done.
                if (asked || attempt == 2) throw new Refusal(Codes.Failed, "Usługa pomocnika przerwała połączenie: " + failed);
                Thread.Sleep(300);
            }
        }

        static void Say(Stream s, JObj what)
        {
            byte[] b = Lines.Bytes(Json.Write(what));
            s.Write(b, 0, b.Length);
        }

        static Dictionary<string, object> Listen(LineReader answers, long to)
        {
            for (string line; (line = answers.Read()) != null; )
            {
                Dictionary<string, object> m = Json.ParseObject(line);
                if (Json.Long(m, "re", 0) == to) return m;
            }
            throw new EndOfStreamException("koniec odpowiedzi");
        }
    }
}
