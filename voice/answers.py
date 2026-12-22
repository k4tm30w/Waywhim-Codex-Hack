"""Spoken answers sourced from the repository's tour knowledge base."""

import re

# Earlier patterns take precedence over broader prompts such as "tell me about it".
GENERAL = (
    (r"opening hours|hours of operation|what time|open (now|today|tomorrow)|can i (go in|enter)",
     "The tour doesn't have current opening hours or access information. Check the venue's current visitor information."),
    (r"how (do i|can i) (get|go|walk)|directions|how far|which way|how long (to|is the walk)",
     "I don't have live navigation. Check a current map and use designated crossings."),
    (r"great world|gay world|happy world",
     "They're separate sites. New World was near Jalan Besar, Great World was near Kim Seng and River Valley, and Happy World, later called Gay World, was near Geylang."),
)

RACECOURSE = (
    (r"plane|aircraft|aviation|flight|aeroplane|airplane|airfield|landed",
     "A National Heritage Board account records the first international flight landing at the former racecourse in 1919."),
    (r"war|occupation|surrender|soldier|1942",
     "In February 1942, during the Second World War, surrendered Indian soldiers were assembled at Farrer Park."),
    (r"why.*(?:name|called|road)|name.*(?:come|mean)|why race course road",
     "Race Course Road takes its name from the former Singapore Racecourse at Farrer Park."),
    (r"who.*(?:start|found|build|built|establish|open)|which club|sporting club",
     "The Singapore Sporting Club was formed in 1842 and established the racecourse, which opened in 1843."),
    (r"when.*(?:start|open|built|beg|establish)|what year|how old|first race",
     "Singapore's first racecourse opened here in 1843."),
    (r"still|today|now|disappear|remains|what happened to the (?:race ?course|track)",
     "The historical racecourse is gone. The district has changed substantially, and Race Course Road preserves its name."),
    (r"where|address|how (?:big|large)|how much land",
     "The tour uses 74 Race Course Road as its historical reference. The racecourse grounds covered a wider area."),
    (r"polo|golf|other (?:sport|activit)|(?:only|just).*rac(?:ing|es)|besides|apart from|what.*(?:do|used for)",
     "Besides horse racing, the grounds hosted polo and golf in the nineteenth century."),
    (r"who (?:came|attended|watched)|popular|social|important",
     "The races brought together spectators from different communities and made Farrer Park a gathering place for recreation."),
    (r"what (?:was|is) (?:here|this|the race ?course)|tell me (?:more|about)|history|what happened here",
     "In 1843, Singapore's first racecourse opened here. Racing drew spectators from different communities, and the grounds also hosted polo and golf."),
)

NEW_WORLD = (
    (r"(?:why|how come).*(?:clos|shut|end|disappear)|what happened to (?:the park|new world)",
     "New World's popularity declined as television, new malls, and other entertainment options grew. It closed in 1987."),
    (r"when.*(?:clos|shut|end)|what year.*(?:clos|shut|end)",
     "New World Amusement Park closed in 1987."),
    (r"who.*(?:found|start|built|build|establish|open|own)|brother|founder",
     "Brothers Ong Boon Tat and Ong Peng Hock founded New World Amusement Park."),
    (r"when.*(?:open|start|built|beg|establish)|what year|how old",
     "New World Amusement Park opened on the first of August, 1923."),
    (r"where|address|what street|what road",
     "New World stood near Jalan Besar, Kitchener Road, Serangoon Road, and Petain Road. City Square Mall now occupies part of its former grounds."),
    (r"now|today|still|replaced|mall|what.*(?:became|left)",
     "City Square Mall and other developments now occupy the former New World grounds."),
    (r"show|cinema|movie|opera|cabaret|box(?:ing|ers)",
     "New World offered open-air cinema, boxing, opera, and cabaret, as well as carnival rides."),
    (r"ride|wheel|carousel|ghost train|bumper car|attraction|what.*(?:do|play|see)|fun",
     "Visitors could ride the Ferris wheel or carousel. Later attractions included a ghost train and bumper cars."),
    (r"popular|social|important",
     "New World was a major place for Singaporeans to meet and enjoy entertainment before television and modern malls became widely accessible."),
    (r"what (?:was|is) (?:here|this|new world)|tell me (?:more|about)|history|what happened here",
     "New World opened in 1923. People came for carnival rides, boxing, opera, and open-air cinema. City Square Mall stands on part of its former grounds."),
)

RULES = tuple(tuple((re.compile(pattern), answer) for pattern, answer in rules)
              for rules in (GENERAL, RACECOURSE, NEW_WORLD))
RETRY = "I didn't catch a question. Could you say it again?"
FALLBACKS = (
    "The tour notes don't cover that question here. Try asking about the racecourse opening, its sports, or its aviation history.",
    "The tour notes don't cover that question here. Try asking about New World's rides, founders, or closing.",
)
TRUSTED_ANSWERS = frozenset(
    answer for rules in RULES for _, answer in rules
).union((RETRY,), FALLBACKS)


def answer_question(text: str, stop: int) -> str:
    question = " ".join(re.findall(r"[a-z0-9]+", text.casefold()))
    if not question:
        return RETRY
    for rules in (RULES[0], RULES[stop + 1]):
        for pattern, answer in rules:
            if pattern.search(question):
                # An explicitly named different stop shouldn't inherit facts from this one.
                if rules is not RULES[0] and (
                    (stop == 0 and re.search(r"new world|city square mall", question))
                    or (stop == 1 and re.search(r"race ?course|farrer park", question))
                ):
                    break
                return answer
    return FALLBACKS[stop]
