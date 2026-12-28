package dev.harold.portfolio.admin;

import org.springframework.boot.jackson.JacksonComponent;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.jdk.StringDeserializer;

/** SEC-07 : la base refuse le caractère nul. Aucun clavier ne l'écrit : une demande qui en contient un est refusée dès l'entrée, dans chaque champ. */
@JacksonComponent
class ReceivedText extends StringDeserializer {

    @Override
    public String deserialize(JsonParser parser, DeserializationContext context) {
        String text = super.deserialize(parser, context);
        return text == null || text.indexOf('\0') < 0 ? text : context.reportInputMismatch(this, "Un texte contient un caractère nul");
    }
}
